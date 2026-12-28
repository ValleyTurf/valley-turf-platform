// Daily ops digest (Ryan's request) -- one email, once a day, rounding
// up the things most likely to quietly slip through the cracks:
// unlogged job costs, visits with no photos on file, quotes that were
// approved but never turned into a scheduled job, and timeclock/job-timer
// entries that look like someone forgot to stop them. See migration
// 064_add_daily_digest_settings.sql for the settings row (on/off +
// recipient list, editable from Settings > Notifications) and
// app/api/ops/send-daily-digest/route.ts for the cron entry point.
//
// Pure data-gathering lives here; lib/notifications.ts's
// sendDailyDigestEmail() owns the actual HTML rendering, same split as
// every other automated send in this app.
import { deleteOldQuoteDrafts, listQuoteDrafts } from "@/lib/quoteDrafts";
import { selectByIds } from "@/lib/selectByIds";
import { draftAgeLabel, listUnsentDraftQuotes } from "@/lib/draftQuotes";
import { describeTwilioError } from "@/lib/textDeliveryStatus";
import { loadNeedsReply } from "@/lib/needsReply";
import { listDueTasks, taskLine } from "@/lib/tasks";
import { formatWaiting } from "@/lib/needsReplyLogic";
import { elapsedMinutes, firstQuoteSentAt, formatDuration } from "@/lib/quoteSpeedLogic";
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { parseLaborEmployeeName } from "@/lib/laborMaterialName";
import { toNumber } from "@/lib/format";
import {
  sendDailyDigestEmail,
  type DailyDigestData,
  type UnpaidInvoicesSection,
} from "@/lib/notifications";
import { loadTruckServiceLog } from "@/lib/truckMaintenance";
import { describeDue, dueItems } from "@/lib/truckMaintenanceLogic";
import { previewPendingVisitReminders } from "@/lib/visitReminders";
import { describeGap, findRecurringScheduleGaps } from "@/lib/recurringGaps";
import { listRecentPageErrors } from "@/lib/pageErrors";
import { listRecentFailedAutopayCharges } from "@/lib/autopaySchedule";
import {
  listSkippedInvoicedVisits,
  previewTomorrowsMonthAheadCharges,
} from "@/lib/autopayPrepay";

const BUSINESS_UTC_OFFSET = "-07:00";

// Same fixed floor as job-costs/page.tsx's HIDE_VISITS_BEFORE -- keep
// these two in sync. Duplicated rather than imported since that file is
// a page component (nothing in it is meant to be a shared module entry
// point); see that file's own comment for why the floor exists at all.
const HIDE_VISITS_BEFORE = "2026-08-19";

// Cap on how many example rows each section lists inline in the email --
// this is a nudge to go look at the real page, not a replacement for it.
const SAMPLE_LIMIT = 8;

function addDaysToPhoenixDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

// Invoice ratings of 4 or below from the last 24h (ROADMAP.md Fresh
// Ideas #10) -- a backstop alongside lib/notifications.ts's
// sendLowRatingAlert, which already fires immediately per-rating; this
// section is the "didn't miss anything overnight" net, not the primary
// alert path.
type LowRatingRow = {
  invoice_number: string | null;
  customer_name: string | null;
  score: number;
};

async function countLowRatings(): Promise<{ count: number; sample: string[] }> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabaseServer
    .from("invoice_ratings")
    .select("invoice_number, customer_name, score")
    .lte("score", 4)
    .gte("created_at", since)
    .order("created_at", { ascending: false });

  if (error || !data) return { count: 0, sample: [] };

  const rows = data as LowRatingRow[];

  return {
    count: rows.length,
    sample: rows
      .slice(0, SAMPLE_LIMIT)
      .map(
        (row) =>
          `${row.customer_name || "Unknown customer"} -- ${row.score}/5 stars (invoice ${
            row.invoice_number || "—"
          })`
      ),
  };
}

type VisitCostingRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  title: string | null;
  start_at: string | null;
};

type UsageRow = {
  jobber_visit_id: string;
  material_id: string;
  quantity_used: number | string;
};

// Same "Fuel + Labor" completeness check as job-costs/page.tsx -- see
// that file for the full reasoning. Kept in sync manually rather than
// imported since the page computes it inline against page-specific
// pagination state; if that page ever gets a proper exported helper,
// this should switch to calling it instead of re-deriving the same
// logic a second place.
async function countUnloggedJobCosts(): Promise<{
  count: number;
  sample: string[];
}> {
  const nowIso = new Date().toISOString();

  const [materialsResult, visitsResult] = await Promise.all([
    supabaseServer
      .from("materials")
      .select("id, name")
      .or(`end_date.is.null,end_date.gt.${HIDE_VISITS_BEFORE}`),
    supabaseServer
      .from("visit_costing_list")
      .select("jobber_visit_id, jobber_client_id, customer_name, job_number, title, start_at")
      .not("start_at", "is", null)
      .lte("start_at", nowIso)
      .gte("start_at", `${HIDE_VISITS_BEFORE}T00:00:00${BUSINESS_UTC_OFFSET}`),
  ]);

  const materials = (materialsResult.data ?? []) as { id: string; name: string }[];
  const rawVisits = (visitsResult.data ?? []) as VisitCostingRow[];

  if (rawVisits.length === 0) return { count: 0, sample: [] };

  // visit_costing_list (a view) doesn't carry job_status, so a
  // canceled/archived job's visit had no way to ever drop off this
  // section -- same gap job-costs/page.tsx already had to work around
  // (see that file's comment above its own archivedVisitIds filter).
  // Cross-referenced against jobber_visits by id rather than touching
  // the view, since job-costs/page.tsx also reads visit_costing_list and
  // shouldn't be affected by a digest-only concern.
  //
  // Also pull completed_at: Jobber archives a one-off job as soon as
  // it's completed/invoiced (normal closure, not cancellation), so
  // job_status === "archived" alone can't tell a truly-canceled visit
  // apart from a legitimately-finished one-off. A visit that already
  // has completed_at set actually happened and still needs its costs
  // logged -- only treat "archived" as exclusion-worthy when the visit
  // never completed (the real cancellation case).
  const rawVisitIds = rawVisits.map((visit) => visit.jobber_visit_id);
  // Batched (lib/selectByIds.ts): one request with every id since the
  // costing start date grew too long and failed silently.
  const { rows: statusRows } = await selectByIds<{
    jobber_visit_id: string;
    job_status: string | null;
    completed_at: string | null;
  }>("jobber_visits", "jobber_visit_id, job_status, completed_at", "jobber_visit_id", rawVisitIds);

  const archivedVisitIds = new Set(
    (
      (statusRows ?? []) as {
        jobber_visit_id: string;
        job_status: string | null;
        completed_at: string | null;
      }[]
    )
      .filter((row) => row.job_status === "archived" && !row.completed_at)
      .map((row) => row.jobber_visit_id)
  );

  const visits = rawVisits.filter((visit) => !archivedVisitIds.has(visit.jobber_visit_id));

  if (visits.length === 0) return { count: 0, sample: [] };

  const fuelMaterialIds = new Set(
    materials.filter((m) => m.name.trim().toLowerCase() === "fuel").map((m) => m.id)
  );
  const laborMaterialIds = new Set(
    materials.filter((m) => parseLaborEmployeeName(m.name)).map((m) => m.id)
  );

  const visitIds = visits.map((v) => v.jobber_visit_id);
  const { rows: usageRows, error: usageError } = await selectByIds<UsageRow>(
    "visit_material_usage",
    "jobber_visit_id, material_id, quantity_used",
    "jobber_visit_id",
    visitIds
  );

  // Can't tell what's logged: report nothing rather than every visit.
  if (usageError) return { count: 0, sample: [] };
  const hasFuelByVisit = new Set<string>();
  const hasLaborByVisit = new Set<string>();

  for (const row of usageRows) {
    if (toNumber(row.quantity_used) <= 0) continue;
    if (fuelMaterialIds.has(row.material_id)) hasFuelByVisit.add(row.jobber_visit_id);
    if (laborMaterialIds.has(row.material_id)) hasLaborByVisit.add(row.jobber_visit_id);
  }

  function isCostingDone(visitId: string): boolean {
    const fuelOk = fuelMaterialIds.size === 0 || hasFuelByVisit.has(visitId);
    const laborOk = laborMaterialIds.size === 0 || hasLaborByVisit.has(visitId);
    return fuelOk && laborOk;
  }

  const unlogged = visits.filter((v) => !isCostingDone(v.jobber_visit_id));

  return {
    count: unlogged.length,
    sample: unlogged.slice(0, SAMPLE_LIMIT).map((v) => {
      const who = v.customer_name ?? "Unknown customer";
      const what = v.title ?? v.job_number ?? "visit";
      return `${who} -- ${what}`;
    }),
  };
}

type CompletedVisitRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  title: string | null;
};

// Visits marked completed in the last 7 days (Phoenix) with zero photos
// across every visit_notes row for that visit -- a visit can have
// several note rows, each with its own (possibly empty) photo_paths
// array, so this has to union across all of them rather than just
// checking row existence. See lib/visitNotes.ts for the table/bucket
// this reads.
//
// Deliberately a rolling 7-day window rather than just "yesterday"
// (Ryan's request) -- a job missing photos should keep showing up in
// the digest every morning until someone actually adds the photos, not
// just get one day of visibility and then silently drop off.
const MISSING_PHOTOS_LOOKBACK_DAYS = 7;

async function countVisitsMissingPhotos(): Promise<{
  count: number;
  sample: string[];
}> {
  const todayPhoenix = toPhoenixDateString(new Date().toISOString());
  if (!todayPhoenix) return { count: 0, sample: [] };
  const windowStart = addDaysToPhoenixDate(todayPhoenix, -MISSING_PHOTOS_LOOKBACK_DAYS);

  // No job_status filter here: every row already satisfies
  // visit_status = COMPLETED with completed_at in-window, so it happened
  // regardless of what its job's status later became. Jobber archives a
  // one-off job as soon as it's completed/invoiced, so filtering out
  // job_status = "archived" would silently drop most completed one-off
  // visits from this check -- exactly the visits most likely to need a
  // photo reminder.
  const { data: visitsData } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_client_id, customer_name, title")
    .eq("visit_status", "COMPLETED")
    .gte("completed_at", `${windowStart}T00:00:00${BUSINESS_UTC_OFFSET}`)
    .lt("completed_at", `${todayPhoenix}T00:00:00${BUSINESS_UTC_OFFSET}`)
    .not("jobber_client_id", "is", null);

  const visits = (visitsData ?? []) as CompletedVisitRow[];
  if (visits.length === 0) return { count: 0, sample: [] };

  const visitIds = visits.map((v) => v.jobber_visit_id);
  const { data: notesData } = await supabaseServer
    .from("visit_notes")
    .select("jobber_visit_id, photo_paths")
    .in("jobber_visit_id", visitIds);

  const photoCountByVisit = new Map<string, number>();
  for (const row of (notesData ?? []) as { jobber_visit_id: string; photo_paths: string[] | null }[]) {
    const existing = photoCountByVisit.get(row.jobber_visit_id) ?? 0;
    photoCountByVisit.set(row.jobber_visit_id, existing + (row.photo_paths?.length ?? 0));
  }

  const missing = visits.filter((v) => (photoCountByVisit.get(v.jobber_visit_id) ?? 0) === 0);

  return {
    count: missing.length,
    sample: missing.slice(0, SAMPLE_LIMIT).map((v) => {
      const who = v.customer_name ?? "Unknown customer";
      const what = v.title ?? "visit";
      return `${who} -- ${what}`;
    }),
  };
}

type InvoiceRow = {
  jobber_invoice_id: string;
  customer_name: string | null;
  invoice_number: string | null;
  status: string | null;
  total: number | string | null;
  due_date: string | null;
};

// Same permissive status check as lib/invoiceReminders.ts's
// isUnpaidAndSendable (kept as a separate copy rather than an import --
// this file only needs the read, not the reminder-sending machinery
// around it): catches both native lowercase and Jobber-synced uppercase
// statuses. Ryan's request -- every currently-outstanding invoice, not
// just ones that happen to be exactly 3 or 10 days overdue like the
// automated reminder rules.
function isUnpaidInvoiceStatus(status: string | null): boolean {
  if (!status) return false;
  const upper = status.toUpperCase();
  return !upper.includes("PAID") && !upper.includes("VOID") && upper !== "DRAFT";
}

// Ryan (2026-09-20): confirmed via a one-off diagnostic that
// jobber_invoices has grown past Supabase/PostgREST's response max-rows
// cap (1250 real rows, cap returning exactly 1000) -- a single unordered,
// unpaginated select like this one silently truncates at that cap, and
// *which* 1000 rows survive isn't stable across calls (it follows
// whatever scan order Postgres happens to pick, not any guaranteed
// ordering), so some invoices -- disproportionately native ones, since
// they're a small fraction of the table -- would randomly vanish from
// this count from one run to the next despite nothing about them
// changing. Paginated in fixed PAGE_SIZE chunks, ordered by the unique
// jobber_invoice_id so each page is a stable, non-overlapping slice, to
// make sure every row in the table actually gets counted.
const JOBBER_INVOICES_PAGE_SIZE = 1000;

async function fetchAllUnpaidInvoiceCandidates(): Promise<InvoiceRow[]> {
  const rows: InvoiceRow[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabaseServer
      .from("jobber_invoices")
      .select("jobber_invoice_id, customer_name, invoice_number, status, total, due_date")
      .not("jobber_client_id", "is", null)
      .order("jobber_invoice_id", { ascending: true })
      .range(from, from + JOBBER_INVOICES_PAGE_SIZE - 1);

    if (error) {
      console.error("Failed to page through jobber_invoices for the daily digest:", error.message);
      break;
    }

    const page = (data ?? []) as InvoiceRow[];
    rows.push(...page);

    if (page.length < JOBBER_INVOICES_PAGE_SIZE) break;
    from += JOBBER_INVOICES_PAGE_SIZE;
  }

  return rows;
}

async function countUnpaidInvoices(): Promise<UnpaidInvoicesSection> {
  const allCandidates = await fetchAllUnpaidInvoiceCandidates();

  const invoices = allCandidates.filter((invoice) => isUnpaidInvoiceStatus(invoice.status));

  // Oldest due date first -- the ones most worth a look land at the top
  // of the sample list rather than in whatever order Supabase happened
  // to return them.
  invoices.sort((a, b) => {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  });

  const totalAmount = invoices.reduce((sum, invoice) => sum + toNumber(invoice.total), 0);

  return {
    count: invoices.length,
    totalAmount,
    sample: invoices.slice(0, SAMPLE_LIMIT).map((invoice) => {
      const who = invoice.customer_name ?? "Unknown customer";
      const number = invoice.invoice_number ?? "—";
      const amount = toNumber(invoice.total).toFixed(2);
      const due = invoice.due_date ?? "no due date";
      return `${who} -- Invoice ${number}, $${amount}, due ${due}`;
    }),
  };
}

type QuoteRow = {
  quote_number: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_phone: string | null;
  price_total: number | string | null;
  customer_id: string | null;
  responded_at: string | null;
  created_at: string | null;
};

// Accepted quotes that never got a job -- attemptQuoteJobConversion runs
// automatically the moment a quote is marked accepted
// (app/(platform)/quotes/actions.ts), so anything still sitting here
// either failed conversion (job_creation_error set) or is a quote that
// was accepted before that automation existed.
//
// A quote only has jobber_job_id when the conversion above created the
// job. If the job was scheduled by hand instead (a person adding it from
// the customer page), the quote stays "accepted, no job" forever even
// though the work is booked or done. So a quote is only reported when
// that customer has no visit on or after the day the quote was accepted.
async function countQuotesApprovedNotScheduled(): Promise<{
  count: number;
  sample: string[];
}> {
  const { data } = await supabaseServer
    .from("quotes")
    .select(
      "quote_number, recipient_name, recipient_email, recipient_phone, price_total, customer_id, responded_at, created_at"
    )
    .eq("status", "accepted")
    .is("jobber_job_id", null);

  const candidates = (data ?? []) as QuoteRow[];

  // Quotes written for a lead have no customer_id; find the customer the
  // lead became by matching the email or phone on the quote.
  const clientIdFor = new Map<QuoteRow, string>();
  for (const quote of candidates) {
    if (quote.customer_id) {
      clientIdFor.set(quote, quote.customer_id);
      continue;
    }

    const email = quote.recipient_email?.trim().toLowerCase();
    const phoneDigits = quote.recipient_phone?.replace(/\D/g, "").slice(-10);

    if (email) {
      const { data: byEmail } = await supabaseServer
        .from("customers")
        .select("jobber_client_id")
        .ilike("email", email)
        .not("jobber_client_id", "is", null)
        .limit(1);
      const id = byEmail?.[0]?.jobber_client_id as string | undefined;
      if (id) {
        clientIdFor.set(quote, id);
        continue;
      }
    }

    if (phoneDigits && phoneDigits.length === 10) {
      const { data: byPhone } = await supabaseServer
        .from("customers")
        .select("jobber_client_id")
        .ilike("phone", `%${phoneDigits.slice(0, 3)}%${phoneDigits.slice(3, 6)}%${phoneDigits.slice(6)}`)
        .not("jobber_client_id", "is", null)
        .limit(1);
      const id = byPhone?.[0]?.jobber_client_id as string | undefined;
      if (id) clientIdFor.set(quote, id);
    }
  }

  const quotes: QuoteRow[] = [];
  for (const quote of candidates) {
    const clientId = clientIdFor.get(quote);
    const acceptedAt = quote.responded_at ?? quote.created_at;

    if (clientId && acceptedAt) {
      const { data: visits } = await supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id")
        .eq("jobber_client_id", clientId)
        .gte("start_at", acceptedAt)
        .limit(1);

      if ((visits ?? []).length > 0) continue;
    }

    quotes.push(quote);
  }

  return {
    count: quotes.length,
    sample: quotes.slice(0, SAMPLE_LIMIT).map((q) => {
      const who = q.recipient_name ?? "Unknown";
      const number = q.quote_number ?? "—";
      return `${who} -- Quote ${number}`;
    }),
  };
}

type UserRow = {
  id: string;
  name: string | null;
};

type OpenShiftRow = {
  user_id: string;
  clocked_in_at: string;
};

type OpenTimerRow = {
  jobber_visit_id: string;
  user_id: string;
  started_at: string;
};

// Only flags shifts/timers that were already running before today
// started (Phoenix) -- the digest runs early morning, so anything open
// from a prior day is almost certainly someone forgetting to stop it,
// not a job genuinely still in progress right now.
async function findTimecardIssues(): Promise<{
  openShifts: { count: number; sample: string[] };
  openTimers: { count: number; sample: string[] };
}> {
  const todayPhoenix = toPhoenixDateString(new Date().toISOString());
  const startOfToday = todayPhoenix ? `${todayPhoenix}T00:00:00${BUSINESS_UTC_OFFSET}` : null;

  const [shiftsResult, timersResult] = await Promise.all([
    supabaseServer
      .from("shift_time_logs")
      .select("user_id, clocked_in_at")
      .is("clocked_out_at", null),
    supabaseServer
      .from("visit_time_logs")
      .select("jobber_visit_id, user_id, started_at")
      .is("stopped_at", null),
  ]);

  const openShiftsAll = (shiftsResult.data ?? []) as OpenShiftRow[];
  const openTimersAll = (timersResult.data ?? []) as OpenTimerRow[];

  const openShifts = startOfToday
    ? openShiftsAll.filter((s) => s.clocked_in_at < startOfToday)
    : openShiftsAll;
  const openTimers = startOfToday
    ? openTimersAll.filter((t) => t.started_at < startOfToday)
    : openTimersAll;

  const userIds = Array.from(
    new Set([...openShifts.map((s) => s.user_id), ...openTimers.map((t) => t.user_id)])
  );

  const { data: usersData } =
    userIds.length > 0
      ? await supabaseServer.from("users").select("id, name").in("id", userIds)
      : { data: [] as UserRow[] };

  const nameById = new Map(
    ((usersData ?? []) as UserRow[]).map((u) => [u.id, u.name ?? "Unknown"])
  );

  return {
    openShifts: {
      count: openShifts.length,
      sample: openShifts.slice(0, SAMPLE_LIMIT).map((s) => {
        const name = nameById.get(s.user_id) ?? "Unknown";
        const since = new Date(s.clocked_in_at).toLocaleString("en-US", {
          timeZone: "America/Phoenix",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        return `${name} -- clocked in since ${since}`;
      }),
    },
    openTimers: {
      count: openTimers.length,
      sample: openTimers.slice(0, SAMPLE_LIMIT).map((t) => {
        const name = nameById.get(t.user_id) ?? "Unknown";
        const since = new Date(t.started_at).toLocaleString("en-US", {
          timeZone: "America/Phoenix",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        return `${name} -- job timer running since ${since}`;
      }),
    },
  };
}

// Holes in recurring schedules (see lib/recurringGaps.ts). A failed
// check reports as "nothing found" rather than failing the whole digest
// -- same as every other section here.
async function countScheduleGaps(): Promise<{ count: number; sample: string[] }> {
  try {
    const { gaps } = await findRecurringScheduleGaps();

    return {
      count: gaps.length,
      sample: gaps.slice(0, SAMPLE_LIMIT).map(describeGap),
    };
  } catch (error) {
    console.error("Schedule gap check failed:", error);
    return { count: 0, sample: [] };
  }
}

// Pages/actions that crashed in the last 24h (lib/pageErrors.ts).
async function countPageErrors(): Promise<{ count: number; sample: string[] }> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const errors = await listRecentPageErrors(since);

    return {
      count: errors.length,
      sample: errors
        .slice(0, SAMPLE_LIMIT)
        .map(
          (e) =>
            `${e.path ?? "unknown page"} -- ${(e.message ?? "no message recorded").slice(0, 160)}`
        ),
    };
  } catch (error) {
    console.error("Page error lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// Autopay card charges that failed in the last 24h and whose invoice
// is still unpaid (lib/autopaySchedule.ts). A failed scheduled charge
// is not retried automatically, so this is where it gets noticed.
async function countFailedAutopayCharges(): Promise<{ count: number; sample: string[] }> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const failures = await listRecentFailedAutopayCharges(since);

    return {
      count: failures.length,
      sample: failures
        .slice(0, SAMPLE_LIMIT)
        .map(
          (f) =>
            `${f.customerName || "Unknown customer"} -- invoice ${f.invoiceNumber}: ${(
              f.error ?? "charge failed"
            ).slice(0, 140)}`
        ),
    };
  } catch (error) {
    console.error("Failed autopay lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// Truck service items that are overdue or due within 500 miles / 30 days
// (lib/truckMaintenanceLogic.ts). Quiet until the first entry is logged.
// Automatic invoicing results in the last 24h, from the audit log rows
// lib/autoInvoice.ts writes (entity_type auto_invoice).
async function countAutoInvoices(): Promise<{
  invoiced: { count: number; sample: string[] };
  skipped: { count: number; sample: string[] };
}> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabaseServer
    .from("audit_log")
    .select("entity_label, created_at")
    .eq("entity_type", "auto_invoice")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(500);

  const labels = (data ?? []).map((row) => (row.entity_label as string | null) ?? "");
  const invoiced = labels.filter((label) => label.startsWith("Invoiced automatically: "));
  const skipped = labels.filter((label) => label.startsWith("Not invoiced automatically: "));

  return {
    invoiced: {
      count: invoiced.length,
      sample: invoiced.slice(0, SAMPLE_LIMIT).map((label) => label.replace("Invoiced automatically: ", "")),
    },
    skipped: {
      count: skipped.length,
      sample: skipped.slice(0, SAMPLE_LIMIT).map((label) => label.replace("Not invoiced automatically: ", "")),
    },
  };
}

async function countUnsentQuotes(): Promise<{ count: number; sample: string[] }> {
  const drafts = await listUnsentDraftQuotes();
  return {
    count: drafts.length,
    sample: drafts
      .slice(0, SAMPLE_LIMIT)
      .map((d) => `${d.recipientName} -- $${d.total.toFixed(2)}, in draft ${draftAgeLabel(d.createdAt)}`),
  };
}

async function countTruckServiceDue(): Promise<{ count: number; sample: string[] }> {
  try {
    const entries = await loadTruckServiceLog();
    const today = toPhoenixDateString(new Date().toISOString()) ?? "";
    const flagged = dueItems(entries, today).filter((item) => item.status !== "ok");

    return {
      count: flagged.length,
      sample: flagged
        .slice(0, SAMPLE_LIMIT)
        .map((item) => `${item.serviceType}: ${describeDue(item)}${item.status === "overdue" ? " (overdue)" : ""}`),
    };
  } catch (error) {
    // The table may not exist yet (migration 130); never break the digest.
    console.error("Truck service lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// Customer texts the carrier did not deliver (lib/twilioDelivery.ts fills
// in contact_history.delivery_status from Twilio's callbacks). Before
// this, a blocked invoice text went unnoticed.
async function countFailedTexts(): Promise<{ count: number; sample: string[] }> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabaseServer
      .from("contact_history")
      .select(
        "jobber_client_id, subject, delivery_error_code, delivery_fallback_at, customers(full_name, first_name, last_name, company_name, email)"
      )
      .in("delivery_status", ["failed", "undelivered"])
      .gte("delivery_updated_at", since)
      .order("delivery_updated_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Failed text lookup failed:", error.message);
      return { count: 0, sample: [] };
    }

    type Row = {
      subject: string | null;
      delivery_error_code: string | null;
      delivery_fallback_at: string | null;
      customers:
        | {
            full_name: string | null;
            first_name: string | null;
            last_name: string | null;
            company_name: string | null;
            email: string | null;
          }
        | {
            full_name: string | null;
            first_name: string | null;
            last_name: string | null;
            company_name: string | null;
            email: string | null;
          }[]
        | null;
    };

    const rows = (data ?? []) as unknown as Row[];

    return {
      count: rows.length,
      sample: rows.slice(0, SAMPLE_LIMIT).map((row) => {
        const customer = Array.isArray(row.customers) ? row.customers[0] : row.customers;
        const who =
          customer?.full_name ||
          [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") ||
          customer?.company_name ||
          "Unknown customer";
        const outcome = row.delivery_fallback_at
          ? "emailed a copy instead"
          : customer?.email
            ? "no email copy sent"
            : "no email on file, so they have not seen it";

        return `${who} -- ${row.subject ?? "text"}: ${describeTwilioError(
          row.delivery_error_code
        )} (${outcome})`;
      }),
    };
  } catch (error) {
    console.error("Failed text lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

async function countDueTasks(): Promise<{ count: number; sample: string[] }> {
  const due = await listDueTasks().catch(() => []);
  return { count: due.length, sample: due.slice(0, SAMPLE_LIMIT).map(taskLine) };
}

// Customers who wrote to us more than a day ago and are still waiting on
// an answer (lib/needsReply.ts).
async function countWaitingReplies(): Promise<{ count: number; sample: string[] }> {
  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const waiting = (await loadNeedsReply()).filter((thread) => thread.since <= cutoff);

    if (waiting.length === 0) return { count: 0, sample: [] };

    const { data } = await supabaseServer
      .from("customers")
      .select("jobber_client_id, full_name")
      .in(
        "jobber_client_id",
        waiting.slice(0, SAMPLE_LIMIT).map((thread) => thread.clientId)
      );

    const nameById = new Map(
      ((data ?? []) as { jobber_client_id: string; full_name: string | null }[]).map(
        (row) => [row.jobber_client_id, row.full_name || "Unnamed customer"]
      )
    );
    const now = new Date();

    return {
      count: waiting.length,
      sample: waiting
        .slice(0, SAMPLE_LIMIT)
        .map(
          (thread) =>
            `${nameById.get(thread.clientId) ?? "Unnamed customer"} -- waiting ${formatWaiting(
              thread.since,
              now
            )}`
        ),
    };
  } catch (error) {
    console.error("Waiting replies lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// New leads from the last 30 days that are more than a day old and still
// have no quote sent -- the "nobody answered this one" net. Leads marked
// lost or "can't quote" are excluded.
async function countWaitingLeads(): Promise<{ count: number; sample: string[] }> {
  try {
    const now = new Date();
    const oldest = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const [leadsResult, quotesResult] = await Promise.all([
      supabaseServer
        .from("leads")
        .select("id, first_name, last_name, status, created_at, jobber_client_id")
        .gte("created_at", oldest)
        .lte("created_at", cutoff)
        .order("created_at", { ascending: true }),
      supabaseServer
        .from("quotes")
        .select("lead_id, customer_id, status, sent_at, created_at")
        .gte("created_at", oldest),
    ]);

    const quotes = (quotesResult.data ?? []) as {
      lead_id: string | null;
      customer_id: string | null;
      status: string | null;
      sent_at: string | null;
      created_at: string | null;
    }[];

    const waiting = ((leadsResult.data ?? []) as {
      id: string;
      first_name: string | null;
      last_name: string | null;
      status: string | null;
      created_at: string;
      jobber_client_id: string | null;
    }[]).filter((lead) => {
      const status = (lead.status || "new").toLowerCase();
      if (status !== "new" && status !== "contacted") return false;

      const mine = quotes.filter(
        (quote) =>
          quote.lead_id === lead.id ||
          (lead.jobber_client_id && quote.customer_id === lead.jobber_client_id)
      );

      return firstQuoteSentAt(mine) === null;
    });

    return {
      count: waiting.length,
      sample: waiting.slice(0, SAMPLE_LIMIT).map((lead) => {
        const name =
          [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "Unnamed lead";
        const minutes = elapsedMinutes(lead.created_at, now) ?? 0;
        return `${name} -- waiting ${formatDuration(minutes)}`;
      }),
    };
  } catch (error) {
    console.error("Waiting leads lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// Website quote forms started but not sent (lib/quoteDrafts.ts). Also
// clears out ones older than 30 days, once a day.
async function countUnfinishedQuotes(): Promise<{ count: number; sample: string[] }> {
  try {
    await deleteOldQuoteDrafts();
    const drafts = await listQuoteDrafts();
    return {
      count: drafts.length,
      sample: drafts
        .slice(0, SAMPLE_LIMIT)
        .map((d) => [d.full_name || "No name", d.phone, d.email].filter(Boolean).join(" -- ")),
    };
  } catch (error) {
    console.error("Unfinished quote forms lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

// Pay-ahead customers whose card is charged tomorrow, with the amount
// (lib/autopayPrepay.ts) -- the day-before heads-up Ryan asked for when
// he chose to have these charged automatically.
async function countMonthAheadChargesTomorrow(): Promise<{ count: number; sample: string[] }> {
  try {
    const lines = await previewTomorrowsMonthAheadCharges();
    // Every line, not SAMPLE_LIMIT of them: this is a list of charges
    // about to be made, and "+ 6 more" isn't good enough for that.
    return { count: lines.length, sample: lines };
  } catch (error) {
    console.error("Month-ahead autopay preview failed:", error);
    return { count: 0, sample: [] };
  }
}

// Visits skipped or cancelled in the last 7 days that were already
// invoiced -- paid ahead, usually. Nothing is refunded automatically.
async function countSkippedInvoicedVisits(): Promise<{ count: number; sample: string[] }> {
  try {
    const lines = await listSkippedInvoicedVisits();
    return { count: lines.length, sample: lines.slice(0, SAMPLE_LIMIT) };
  } catch (error) {
    console.error("Skipped invoiced visits lookup failed:", error);
    return { count: 0, sample: [] };
  }
}

export type SendDailyDigestResult =
  | { sent: false; reason: string }
  | { sent: true; recipients: number };

export async function sendDailyDigest(): Promise<SendDailyDigestResult> {
  const { data: settingsRow, error: settingsError } = await supabaseServer
    .from("daily_digest_settings")
    .select("enabled, recipient_emails")
    .eq("id", 1)
    .maybeSingle();

  if (settingsError) {
    return { sent: false, reason: `Couldn't load digest settings: ${settingsError.message}` };
  }

  if (!settingsRow || !settingsRow.enabled) {
    return { sent: false, reason: "Daily digest is turned off." };
  }

  const recipients = ((settingsRow.recipient_emails ?? []) as string[]).filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, reason: "No digest recipients configured." };
  }

  const [
    unloggedJobCosts,
    visitsMissingPhotos,
    quotesApprovedNotScheduled,
    timecardIssues,
    unpaidInvoices,
    remindersGoingOutToday,
    lowRatings,
    scheduleGaps,
    pageErrors,
    failedAutopayCharges,
    failedTexts,
    waitingReplies,
    waitingLeads,
    unfinishedQuotes,
    monthAheadChargesTomorrow,
    skippedInvoicedVisits,
    truckService,
    autoInvoices,
    unsentQuotes,
    dueTasks,
  ] = await Promise.all([
    countUnloggedJobCosts(),
    countVisitsMissingPhotos(),
    countQuotesApprovedNotScheduled(),
    findTimecardIssues(),
    countUnpaidInvoices(),
    previewPendingVisitReminders(),
    countLowRatings(),
    countScheduleGaps(),
    countPageErrors(),
    countFailedAutopayCharges(),
    countFailedTexts(),
    countWaitingReplies(),
    countWaitingLeads(),
    countUnfinishedQuotes(),
    countMonthAheadChargesTomorrow(),
    countSkippedInvoicedVisits(),
    countTruckServiceDue(),
    countAutoInvoices(),
    countUnsentQuotes(),
    countDueTasks(),
  ]);

  const data: DailyDigestData = {
    unloggedJobCosts,
    visitsMissingPhotos,
    quotesApprovedNotScheduled,
    openShifts: timecardIssues.openShifts,
    openTimers: timecardIssues.openTimers,
    unpaidInvoices,
    remindersGoingOutToday,
    lowRatings,
    scheduleGaps,
    pageErrors,
    failedAutopayCharges,
    failedTexts,
    waitingReplies,
    waitingLeads,
    unfinishedQuotes,
    monthAheadChargesTomorrow,
    skippedInvoicedVisits,
    truckService,
    autoInvoiced: autoInvoices.invoiced,
    autoInvoiceSkipped: autoInvoices.skipped,
    unsentQuotes,
    dueTasks,
  };

  // Reminders queued for today count toward "is there anything worth
  // sending" too -- Ryan wants that visibility every morning, not only
  // on days something is also broken.
  const totalFlagged =
    data.unloggedJobCosts.count +
    data.visitsMissingPhotos.count +
    data.quotesApprovedNotScheduled.count +
    data.openShifts.count +
    data.openTimers.count +
    data.unpaidInvoices.count +
    data.remindersGoingOutToday.count +
    data.lowRatings.count +
    data.scheduleGaps.count +
    data.pageErrors.count +
    data.failedAutopayCharges.count +
    data.failedTexts.count +
    data.waitingReplies.count +
    data.waitingLeads.count +
    data.unfinishedQuotes.count +
    data.monthAheadChargesTomorrow.count +
    data.skippedInvoicedVisits.count +
    data.truckService.count +
    data.autoInvoiced.count +
    data.autoInvoiceSkipped.count +
    data.unsentQuotes.count +
    data.dueTasks.count;

  if (totalFlagged === 0) {
    return { sent: false, reason: "Nothing to report today -- digest skipped." };
  }

  let delivered = 0;
  for (const toEmail of recipients) {
    const ok = await sendDailyDigestEmail(toEmail, data);
    if (ok) delivered += 1;
  }

  if (delivered === 0) {
    return { sent: false, reason: "Digest email failed to send to every recipient." };
  }

  return { sent: true, recipients: delivered };
}
