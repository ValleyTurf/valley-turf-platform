// Overdue invoice payment reminders (Ryan's request) -- sent by
// app/api/invoices/send-overdue-reminders' daily cron, which just calls
// sendDueInvoiceReminders() below. Same "rules table + dedup-sent table"
// shape as lib/visitReminders.ts, just anchored on an invoice's due_date
// instead of a visit's start_at. See migration
// 063_add_invoice_reminders_and_quote_followups.sql for the schema
// (invoice_reminder_rules -- editable from Settings -- and
// invoice_reminders_sent for per-invoice, per-rule dedup).
//
// Ryan (2026-09-20): originally 3 and 10 days overdue, each firing once.
// Now two phases:
//   1. The fixed-day rules in invoice_reminder_rules (new default: 2, 5,
//      7 days overdue) -- each still fires on the ONE calendar day an
//      invoice's due_date lands that many days back, exactly as before.
//   2. A daily tail: once an invoice is more overdue than the largest
//      enabled fixed-day rule, it gets reminded again every single day
//      until it's paid (see sendDueInvoiceReminders' Phase 2 comment for
//      how that reuses the same dedup table with no schema change).
//
// Ryan (2026-11-15): the daily nagging stays, but on 1, 3, 7 and 14
// days overdue a native invoice gets the INVOICE ITSELF sent again
// (PDF + Pay Now link, the same thing the Resend button sends) instead
// of that day's plain reminder -- see INVOICE_RESEND_DAYS and Phase 0
// in sendDueInvoiceReminders. It records itself in the same
// invoice_reminders_sent dedup table under that day's number, which is
// what makes it "instead of": the fixed-day rule or daily tail that
// would have fired the same day sees it as already handled.
//
// Covers BOTH native and Jobber-synced invoices via the existing
// jobber_invoices mirror table (the same one Invoiced History/Revenue/
// Transactions/Job Costing Analytics already read) -- due_date, status,
// and total all live there regardless of which invoicing path created
// the invoice. The two paths only diverge when building the payment
// link: a native invoice (jobber_invoice_id = "native-<uuid>") gets this
// app's own /pay/[publicToken] page; a real Jobber invoice gets its
// jobber_web_uri (Jobber's own hosted invoice page) since we have no
// payment page of our own for those.
//
// Two manual per-invoice exceptions, both in migrations rather than any
// UI (Ryan just asks in chat when he needs one): invoice_reminder_overrides
// (migration 081) forces an invoice INTO the daily tail early;
// invoice_reminder_snoozes (migration 101, Ryan 2026-10-31 -- "pause
// Katie Ray receiving invoice reminders for one week") forces one OUT of
// every reminder, fixed-day or daily tail, until a given date, then lets
// it resume on its own. Both are checked once, centrally, in
// processReminderBatch below, so neither phase can forget about them.
// Customers billed once a month (lib/monthlyInvoices.ts, the HOAs) are left out
// of all of that and get an email 2 and 5 days past due, then no more.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { sendOverdueInvoiceSms, sendOverdueInvoiceEmail } from "@/lib/notifications";
import { getNotificationRecipients } from "@/lib/customerContacts";
import { getBaseUrl } from "@/lib/baseUrl";
import { getInvoiceById } from "@/lib/invoices";
import { sendInvoiceCopy } from "@/lib/invoiceDelivery";
import { findInvoicesAwaitingScheduledCharge } from "@/lib/autopaySchedule";
import { communityInvoiceTitle } from "@/lib/invoiceSubject";
import { MONTHLY_REMINDER_DAYS } from "@/lib/monthlyInvoiceLogic";
import { monthlyInvoiceClients } from "@/lib/monthlyInvoices";

const NATIVE_PREFIX = "native-";

// Migration 105: a customer whose autopay is set to charge a number of
// days after each invoice isn't overdue-and-ignoring-us while they wait
// for that day -- they're doing exactly what was agreed. Returns the mirror
// ids (native-<uuid>) of invoices in that state so both the re-send
// phase and the reminder phases can leave them alone. Once a charge has
// actually been attempted the invoice is no longer excused (see
// lib/autopaySchedule.ts).
async function awaitingScheduledCharge(
  invoices: { jobber_invoice_id: string; jobber_client_id: string | null }[]
): Promise<Set<string>> {
  const native = invoices.filter((invoice) =>
    invoice.jobber_invoice_id.startsWith(NATIVE_PREFIX)
  );

  if (native.length === 0) return new Set();

  try {
    const awaitingIds = await findInvoicesAwaitingScheduledCharge(
      native.map((invoice) => ({
        invoiceId: invoice.jobber_invoice_id.slice(NATIVE_PREFIX.length),
        jobberClientId: invoice.jobber_client_id,
      }))
    );

    return new Set(Array.from(awaitingIds).map((id) => `${NATIVE_PREFIX}${id}`));
  } catch (error) {
    // Unknown is treated as "not waiting" -- a reminder that maybe
    // shouldn't have gone out beats silently never reminding anyone.
    console.error("Couldn't check scheduled autopay holds:", error);
    return new Set();
  }
}

// Bank (ACH) payments the customer already made that haven't cleared yet
// (Ryan, 2026-12-12: Sarah Tuckett and others who pay by ACH shouldn't get
// "your invoice is due" while their bank is still moving the money). Two
// kinds, besides an autopay bank debit (covered by
// findInvoicesAwaitingScheduledCharge):
//   - a bank payment made from the Pay Now page: a `payments` row still
//     "processing" until Stripe confirms it, days later;
//   - a bank payment made through Jobber: a Jobber payment whose status is
//     still pending/processing.
// If the bank payment fails, those rows stop being pending and the normal
// reminders resume. Unknown is treated as "not clearing", same as above.
async function paymentsStillClearing(
  invoices: { jobber_invoice_id: string }[]
): Promise<Set<string>> {
  const clearing = new Set<string>();
  if (invoices.length === 0) return clearing;

  try {
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const nativeIds = invoices
      .map((invoice) => invoice.jobber_invoice_id)
      .filter((id) => id.startsWith(NATIVE_PREFIX))
      .map((id) => id.slice(NATIVE_PREFIX.length));

    for (let i = 0; i < nativeIds.length; i += 150) {
      const { data } = await supabaseServer
        .from("payments")
        .select("invoice_id")
        .in("invoice_id", nativeIds.slice(i, i + 150))
        .eq("status", "processing")
        .gte("created_at", since);

      for (const row of data ?? []) clearing.add(`${NATIVE_PREFIX}${row.invoice_id as string}`);
    }

    const allIds = invoices.map((invoice) => invoice.jobber_invoice_id);

    for (let i = 0; i < allIds.length; i += 150) {
      const { data: jobberRows } = await supabaseServer
        .from("jobber_payments")
        .select("jobber_invoice_id, transaction_status")
        .in("jobber_invoice_id", allIds.slice(i, i + 150));

      for (const row of jobberRows ?? []) {
        if (/pend|process|initiat/i.test((row.transaction_status as string | null) ?? "")) {
          clearing.add(row.jobber_invoice_id as string);
        }
      }
    }
  } catch (error) {
    console.error("Couldn't check bank payments still clearing:", error);
  }

  return clearing;
}

// Matches Supabase/PostgREST's default response max-rows cap (confirmed
// 2026-09-20 against this same jobber_invoices table via a one-off
// diagnostic -- see lib/dailyDigest.ts's countUnpaidInvoices for the full
// story). The fixed-day rules below query by an exact due_date match, so
// they're never at risk of a result set anywhere near this size, but
// Phase 2's daily tail queries "every invoice overdue by more than N
// days" with no upper bound, so it gets the same paginate-in-chunks
// treatment to stay correct as that result set grows.
const JOBBER_INVOICES_PAGE_SIZE = 1000;

// Days overdue on which the full invoice is re-sent in place of the
// plain reminder. Native invoices only -- a Jobber-hosted invoice has no
// PDF/pay page of ours to send, so it keeps getting the normal reminder.
export const INVOICE_RESEND_DAYS = [1, 3, 7, 14];

type ReminderRule = {
  id: string;
  days_after: number;
};

type ReminderInvoice = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  invoice_number: string | null;
  status: string | null;
  total: number | null;
  due_date: string | null;
  jobber_web_uri: string | null;
};

type ReminderCustomer = {
  jobber_client_id: string;
  phone: string | null;
  email: string | null;
};

export type SendInvoiceRemindersResult = {
  rulesProcessed: number;
  invoicesConsidered: number;
  remindersSent: number;
  // Full invoice re-sends on INVOICE_RESEND_DAYS (also counted in
  // remindersSent, so existing totals keep meaning "messages that went
  // out today").
  invoicesResent: number;
  errors: string[];
};

function addDaysToPhoenixDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

// How many whole days after `earlier` (YYYY-MM-DD) `later` falls -- used
// by Phase 2 to work out each overdue invoice's OWN days-overdue count
// today, since unlike the fixed-day rules that number is different for
// every invoice and changes every day.
function daysBetweenPhoenixDates(earlier: string, later: string): number {
  const [ey, em, ed] = earlier.split("-").map(Number);
  const [ly, lm, ld] = later.split("-").map(Number);
  const earlierMs = Date.UTC(ey, em - 1, ed);
  const laterMs = Date.UTC(ly, lm - 1, ld);
  return Math.round((laterMs - earlierMs) / 86400000);
}

function formatDueDateLabel(dueDate: string | null): string {
  if (!dueDate) return "your due date";

  const [year, month, day] = dueDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (Number.isNaN(date.getTime())) return "your due date";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

// A small, deliberately permissive allowlist rather than an exhaustive
// enum match -- native invoices use lowercase "draft"/"sent"/"paid"
// (lib/payments.ts's mirrorNativeInvoiceInJobberTables), Jobber-synced
// ones carry Jobber's own uppercase invoiceStatus verbatim (sync-invoices'
// route). Catches both casings of paid/void/draft; anything else (sent,
// awaiting payment, past due, etc.) is fair game for a reminder.
function isUnpaidAndSendable(status: string | null): boolean {
  if (!status) return false;
  const upper = status.toUpperCase();
  return !upper.includes("PAID") && !upper.includes("VOID") && upper !== "DRAFT";
}

type PendingReminder = {
  invoice: ReminderInvoice;
  daysAfter: number;
};

// Shared send pipeline for both phases below. Each pending reminder
// carries its own `daysAfter` (a constant per call for Phase 1's fixed
// rules, a different number per invoice for Phase 2's daily tail), so the
// already-sent check can't filter by one shared days_after value the way
// Phase 1 alone used to -- it pulls every invoice_reminders_sent row for
// these invoice ids instead and matches (invoice, daysAfter) pairs in
// memory, which works identically for both phases.
async function processReminderBatch(
  pending: PendingReminder[],
  baseUrl: string,
  result: SendInvoiceRemindersResult,
  describeRule: (daysAfter: number) => string,
  todayPhoenix: string,
  // Email only, and even with their automatic messages off.
  monthly = false
): Promise<void> {
  if (pending.length === 0) return;

  // invoice_reminder_snoozes (migration 101): an invoice paused here is
  // skipped entirely -- not counted as "sent" (so it isn't silently
  // marked done and forgotten), just left alone until snoozed_until. A
  // snooze whose date has already passed is effectively expired and
  // excluded from this query, so it stops affecting anything on its own
  // with no row to clean up.
  const { data: snoozeRows, error: snoozeError } = await supabaseServer
    .from("invoice_reminder_snoozes")
    .select("jobber_invoice_id")
    .gt("snoozed_until", todayPhoenix);

  if (snoozeError) {
    result.errors.push(`Couldn't load invoice reminder snoozes: ${snoozeError.message}`);
  }

  const snoozedIds = new Set(
    (snoozeRows ?? []).map((row) => row.jobber_invoice_id as string)
  );

  const awaitingCharge = await awaitingScheduledCharge(pending.map((p) => p.invoice));
  for (const id of await paymentsStillClearing(pending.map((p) => p.invoice))) awaitingCharge.add(id);

  const unsnoozed = pending.filter(
    (p) =>
      !snoozedIds.has(p.invoice.jobber_invoice_id) &&
      !awaitingCharge.has(p.invoice.jobber_invoice_id)
  );

  if (unsnoozed.length === 0) return;

  const invoiceIds = Array.from(new Set(unsnoozed.map((p) => p.invoice.jobber_invoice_id)));

  const { data: alreadySentData, error: alreadySentError } = await supabaseServer
    .from("invoice_reminders_sent")
    .select("jobber_invoice_id, days_after")
    .in("jobber_invoice_id", invoiceIds);

  if (alreadySentError) {
    result.errors.push(`Couldn't check already-sent reminders: ${alreadySentError.message}`);
    return;
  }

  const alreadySent = new Set(
    (alreadySentData ?? []).map((row) => `${row.jobber_invoice_id}:${row.days_after}`)
  );

  const pendingToSend = unsnoozed.filter(
    (p) => !alreadySent.has(`${p.invoice.jobber_invoice_id}:${p.daysAfter}`)
  );

  if (pendingToSend.length === 0) return;

  const clientIds = Array.from(
    new Set(pendingToSend.map((p) => p.invoice.jobber_client_id).filter(Boolean))
  ) as string[];

  const { data: customersData, error: customersError } = await supabaseServer
    .from("customers")
    .select("jobber_client_id, phone, email")
    .in("jobber_client_id", clientIds.length > 0 ? clientIds : ["__none__"]);

  if (customersError) {
    result.errors.push(`Couldn't load customer contact info: ${customersError.message}`);
    return;
  }

  const customersById = new Map(
    ((customersData ?? []) as ReminderCustomer[]).map((c) => [c.jobber_client_id, c])
  );

  for (const { invoice, daysAfter } of pendingToSend) {
    const customer = invoice.jobber_client_id
      ? customersById.get(invoice.jobber_client_id)
      : null;

    const phone = customer?.phone?.trim() || null;
    const email = customer?.email?.trim() || null;

    if (!phone && !email) continue;

    // Resolve the payment link -- this app's own /pay/[token] for a
    // native invoice, Jobber's hosted invoice page otherwise. A real
    // Jobber invoice with no jobber_web_uri on file (shouldn't happen
    // post-sync, but the column is nullable) has nowhere to send a
    // customer, so it's skipped rather than sending a dead-end message.
    let payUrl: string | null = null;

    if (invoice.jobber_invoice_id.startsWith(NATIVE_PREFIX)) {
      const invoiceId = invoice.jobber_invoice_id.slice(NATIVE_PREFIX.length);
      const { data: nativeInvoice } = await supabaseServer
        .from("invoices")
        .select("public_token")
        .eq("id", invoiceId)
        .maybeSingle();

      if (nativeInvoice?.public_token) {
        payUrl = `${baseUrl}/pay/${nativeInvoice.public_token}`;
      }
    } else {
      payUrl = invoice.jobber_web_uri;
    }

    if (!payUrl) {
      result.errors.push(
        `No payment link available for invoice ${invoice.invoice_number ?? invoice.jobber_invoice_id}; skipped.`
      );
      continue;
    }

    // getNotificationRecipients dedupes by normalized phone/email now
    // (Ryan, 2026-09-20 -- Patrick Durkin was getting the same reminder
    // text twice because his number was on file in two different
    // formats), so each customer gets one text/email per number here
    // even if it's saved more than once.
    const recipients = invoice.jobber_client_id
      ? await getNotificationRecipients(invoice.jobber_client_id, email, phone)
      : { emails: email ? [email] : [], phones: phone ? [phone] : [] };

    const dueDateLabel = formatDueDateLabel(invoice.due_date);
    const total = invoice.total ?? 0;
    const invoiceNumber = invoice.invoice_number ?? "—";

    let delivered = false;

    for (const toEmail of recipients.emails) {
      const sent = await sendOverdueInvoiceEmail({
        toEmail,
        customerName: invoice.customer_name,
        invoiceNumber,
        total,
        dueDateLabel,
        daysAfter,
        payUrl,
        jobberClientId: invoice.jobber_client_id,
        title: monthly ? communityInvoiceTitle(invoice.customer_name, invoice.due_date) : null,
        evenIfOptedOut: monthly,
      });
      delivered = delivered || sent;
    }

    for (const toPhone of monthly ? [] : recipients.phones) {
      const sent = await sendOverdueInvoiceSms(
        toPhone,
        invoice.customer_name,
        invoiceNumber,
        total,
        dueDateLabel,
        payUrl,
        daysAfter,
        invoice.jobber_client_id
      );
      delivered = delivered || sent;
    }

    if (!delivered) {
      result.errors.push(
        `Reminder delivery failed for invoice ${invoiceNumber} (${describeRule(daysAfter)}).`
      );
      continue;
    }

    const { error: insertError } = await supabaseServer.from("invoice_reminders_sent").insert({
      jobber_invoice_id: invoice.jobber_invoice_id,
      days_after: daysAfter,
    });

    if (insertError) {
      result.errors.push(
        `Reminder sent but failed to record for invoice ${invoiceNumber}: ${insertError.message}`
      );
    }

    result.remindersSent += 1;
  }
}

// Phase 0: re-send the invoice itself on each INVOICE_RESEND_DAYS mark.
// Runs before the reminder phases on purpose -- see the header comment
// for how recording the send here suppresses that day's plain reminder.
// Honors the same snoozes as every other reminder, and anything that
// fails here is simply left for the normal reminder phases to pick up
// (nothing is recorded as sent), so a failed re-send never means a
// customer hears nothing that day.
async function resendOverdueInvoices(
  todayPhoenix: string,
  baseUrl: string,
  monthlyClients: Set<string>,
  result: SendInvoiceRemindersResult
): Promise<void> {
  const { data: snoozeRows } = await supabaseServer
    .from("invoice_reminder_snoozes")
    .select("jobber_invoice_id")
    .gt("snoozed_until", todayPhoenix);

  const snoozedIds = new Set(
    (snoozeRows ?? []).map((row) => row.jobber_invoice_id as string)
  );

  for (const daysAfter of INVOICE_RESEND_DAYS) {
    const targetDueDate = addDaysToPhoenixDate(todayPhoenix, -daysAfter);

    const { data: invoicesData, error: invoicesError } = await supabaseServer
      .from("jobber_invoices")
      .select(
        "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, status, total, due_date, jobber_web_uri"
      )
      .eq("due_date", targetDueDate)
      .like("jobber_invoice_id", `${NATIVE_PREFIX}%`)
      .not("jobber_client_id", "is", null);

    if (invoicesError) {
      result.errors.push(
        `Couldn't load invoices for the ${daysAfter}-day invoice re-send: ${invoicesError.message}`
      );
      continue;
    }

    const sendable = ((invoicesData ?? []) as ReminderInvoice[]).filter(
      (invoice) =>
        isUnpaidAndSendable(invoice.status) &&
        !snoozedIds.has(invoice.jobber_invoice_id) &&
        !monthlyClients.has(invoice.jobber_client_id ?? "")
    );

    const awaitingCharge = await awaitingScheduledCharge(sendable);
    for (const id of await paymentsStillClearing(sendable)) awaitingCharge.add(id);
    const candidates = sendable.filter(
      (invoice) => !awaitingCharge.has(invoice.jobber_invoice_id)
    );

    if (candidates.length === 0) continue;

    const { data: alreadySentData, error: alreadySentError } = await supabaseServer
      .from("invoice_reminders_sent")
      .select("jobber_invoice_id")
      .eq("days_after", daysAfter)
      .in(
        "jobber_invoice_id",
        candidates.map((invoice) => invoice.jobber_invoice_id)
      );

    if (alreadySentError) {
      result.errors.push(
        `Couldn't check already-sent invoice re-sends: ${alreadySentError.message}`
      );
      continue;
    }

    const alreadySent = new Set(
      (alreadySentData ?? []).map((row) => row.jobber_invoice_id as string)
    );

    for (const mirror of candidates) {
      if (alreadySent.has(mirror.jobber_invoice_id)) continue;

      const invoice = await getInvoiceById(
        mirror.jobber_invoice_id.slice(NATIVE_PREFIX.length)
      );

      // The mirror row can lag the real invoice by a moment (paid a
      // minute ago, voided, etc.) -- the real row is the one that
      // decides whether anything goes out.
      if (!invoice || (invoice.status !== "sent" && invoice.status !== "overdue")) {
        continue;
      }

      const sendResult = await sendInvoiceCopy(invoice, baseUrl);

      if (!sendResult.ok) {
        result.errors.push(
          `Invoice re-send failed for ${invoice.invoiceNumber} (${daysAfter} days overdue): ${sendResult.error}`
        );
        continue;
      }

      const { error: insertError } = await supabaseServer
        .from("invoice_reminders_sent")
        .insert({ jobber_invoice_id: mirror.jobber_invoice_id, days_after: daysAfter });

      if (insertError) {
        result.errors.push(
          `Invoice ${invoice.invoiceNumber} re-sent but failed to record: ${insertError.message}`
        );
      }

      result.invoicesResent += 1;
      result.remindersSent += 1;
    }
  }
}

export async function sendDueInvoiceReminders(): Promise<SendInvoiceRemindersResult> {
  const result: SendInvoiceRemindersResult = {
    rulesProcessed: 0,
    invoicesConsidered: 0,
    remindersSent: 0,
    invoicesResent: 0,
    errors: [],
  };

  const { data: rulesData, error: rulesError } = await supabaseServer
    .from("invoice_reminder_rules")
    .select("id, days_after")
    .eq("enabled", true);

  if (rulesError) {
    result.errors.push(`Couldn't load invoice reminder rules: ${rulesError.message}`);
    return result;
  }

  const rules = (rulesData ?? []) as ReminderRule[];
  const todayPhoenix = toPhoenixDateString(new Date().toISOString());

  if (!todayPhoenix) {
    result.errors.push("Couldn't determine today's date in Phoenix time.");
    return result;
  }

  const baseUrl = await getBaseUrl();

  const monthlyClients = await monthlyInvoiceClients();
  const isMonthly = (invoice: ReminderInvoice) => monthlyClients.has(invoice.jobber_client_id ?? "");

  await resendOverdueInvoices(todayPhoenix, baseUrl, monthlyClients, result);

  for (const daysAfter of monthlyClients.size > 0 ? MONTHLY_REMINDER_DAYS : []) {
    const { data, error } = await supabaseServer
      .from("jobber_invoices")
      .select(
        "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, status, total, due_date, jobber_web_uri"
      )
      .eq("due_date", addDaysToPhoenixDate(todayPhoenix, -daysAfter))
      .in("jobber_client_id", [...monthlyClients]);

    if (error) {
      result.errors.push(`Couldn't load monthly invoices ${daysAfter} days overdue: ${error.message}`);
      continue;
    }

    const unpaid = ((data ?? []) as ReminderInvoice[]).filter((invoice) => isUnpaidAndSendable(invoice.status));
    result.invoicesConsidered += unpaid.length;
    await processReminderBatch(
      unpaid.map((invoice) => ({ invoice, daysAfter })),
      baseUrl,
      result,
      (days) => `${days} days overdue, monthly invoice`,
      todayPhoenix,
      true
    );
  }

  // Phase 1: the fixed-day rules (Settings > Notifications), each firing
  // on the one exact calendar day an invoice's due_date lands that many
  // days back.
  for (const rule of rules) {
    result.rulesProcessed += 1;

    const targetDueDate = addDaysToPhoenixDate(todayPhoenix, -rule.days_after);

    const { data: invoicesData, error: invoicesError } = await supabaseServer
      .from("jobber_invoices")
      .select(
        "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, status, total, due_date, jobber_web_uri"
      )
      .eq("due_date", targetDueDate)
      .not("jobber_client_id", "is", null);

    if (invoicesError) {
      result.errors.push(
        `Couldn't load invoices for the ${rule.days_after}-day-overdue rule: ${invoicesError.message}`
      );
      continue;
    }

    const invoices = ((invoicesData ?? []) as ReminderInvoice[]).filter(
      (invoice) => isUnpaidAndSendable(invoice.status) && !isMonthly(invoice)
    );
    result.invoicesConsidered += invoices.length;

    await processReminderBatch(
      invoices.map((invoice) => ({ invoice, daysAfter: rule.days_after })),
      baseUrl,
      result,
      (daysAfter) => `${daysAfter}-day-overdue rule`,
      todayPhoenix
    );
  }

  // Phase 2 (Ryan, 2026-09-20): once an invoice is more overdue than the
  // largest enabled fixed-day rule above, keep reminding once a day until
  // it's paid instead of going quiet. Anchored to whichever enabled
  // rule's days_after is largest -- currently 7 -- rather than a
  // hardcoded number, so it keeps working correctly if Settings >
  // Notifications ever changes those values.
  //
  // Each invoice's dedup key here is its OWN actual days-overdue count
  // today (8, 9, 10, ... -- different per invoice, and different every
  // day for the same invoice), so the same (jobber_invoice_id,
  // days_after) row shape invoice_reminders_sent already used for the
  // fixed rules works unchanged for "once per calendar day" too -- no
  // schema change needed, since a new day always means a new days_after
  // value to dedup against.
  const maxFixedRuleDays =
    rules.length > 0 ? Math.max(...rules.map((rule) => rule.days_after)) : null;

  if (maxFixedRuleDays !== null) {
    const tailCutoffDueDate = addDaysToPhoenixDate(todayPhoenix, -(maxFixedRuleDays + 1));

    const tailInvoices: ReminderInvoice[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabaseServer
        .from("jobber_invoices")
        .select(
          "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, status, total, due_date, jobber_web_uri"
        )
        .lte("due_date", tailCutoffDueDate)
        .not("jobber_client_id", "is", null)
        .order("jobber_invoice_id", { ascending: true })
        .range(from, from + JOBBER_INVOICES_PAGE_SIZE - 1);

      if (error) {
        result.errors.push(`Couldn't load invoices for the daily overdue tail: ${error.message}`);
        break;
      }

      const page = (data ?? []) as ReminderInvoice[];
      tailInvoices.push(...page);

      if (page.length < JOBBER_INVOICES_PAGE_SIZE) break;
      from += JOBBER_INVOICES_PAGE_SIZE;
    }

    // Manual per-invoice overrides (Ryan, 2026-09-20 -- Elise Ludeman:
    // wants daily reminders starting now even though her invoice's real
    // due_date (2026-09-29) hasn't arrived yet, since it's already been
    // about a week). invoice_reminder_overrides (migration 081) lists
    // invoice ids that always join the daily tail regardless of
    // due_date, on top of whatever naturally qualifies above. Everything
    // past this point treats them identically to a naturally-overdue
    // invoice -- still gated on isUnpaidAndSendable, still dedup'd per
    // calendar day the same way (daysBetweenPhoenixDates can come out
    // negative for an invoice not technically due yet, e.g. Ludeman's
    // -9 today climbing toward 0 -- still a fine dedup key, since dedup
    // is scoped per invoice id anyway). An override just skips the
    // due_date gate; nothing else about how the reminder is built or
    // sent changes.
    const { data: overrideRows, error: overrideError } = await supabaseServer
      .from("invoice_reminder_overrides")
      .select("jobber_invoice_id");

    if (overrideError) {
      result.errors.push(`Couldn't load invoice reminder overrides: ${overrideError.message}`);
    }

    const naturalIds = new Set(tailInvoices.map((invoice) => invoice.jobber_invoice_id));
    const missingOverrideIds = (overrideRows ?? [])
      .map((row) => row.jobber_invoice_id as string)
      .filter((id) => !naturalIds.has(id));

    if (missingOverrideIds.length > 0) {
      const { data: overrideInvoiceRows, error: overrideInvoiceError } = await supabaseServer
        .from("jobber_invoices")
        .select(
          "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, status, total, due_date, jobber_web_uri"
        )
        .in("jobber_invoice_id", missingOverrideIds);

      if (overrideInvoiceError) {
        result.errors.push(
          `Couldn't load override invoices for the daily tail: ${overrideInvoiceError.message}`
        );
      } else {
        tailInvoices.push(...((overrideInvoiceRows ?? []) as ReminderInvoice[]));
      }
    }

    const pendingTail: PendingReminder[] = tailInvoices
      .filter((invoice) => invoice.due_date && isUnpaidAndSendable(invoice.status) && !isMonthly(invoice))
      .map((invoice) => ({
        invoice,
        daysAfter: daysBetweenPhoenixDates(invoice.due_date as string, todayPhoenix),
      }));

    result.invoicesConsidered += pendingTail.length;

    await processReminderBatch(
      pendingTail,
      baseUrl,
      result,
      (daysAfter) => `${daysAfter}-day daily overdue tail`,
      todayPhoenix
    );
  }

  return result;
}
