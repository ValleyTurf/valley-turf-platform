// Processes queued Jobber webhook events (rows in jobber_webhook_events).
//
// This used to live entirely inside app/api/jobber/process-webhooks'
// GET handler and only ran off a twice-daily cron. Moved into lib/ so it
// can also be called in-process the moment a webhook is received (see
// app/api/jobber/webhook/route.ts), instead of every event waiting up
// to ~12 hours for the next cron tick. The cron-triggered GET route
// still exists as a backstop/catch-up mechanism and a manual "process
// now" button.
import { jobberGraphQL } from "@/lib/jobber";
import { supabaseServer } from "@/lib/supabase-server";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { resolveCustomerId } from "@/lib/customerAliases";

type WebhookEvent = {
  id: string;
  topic: string;
  jobber_item_id: string | null;
  status: string;
  attempts: number;
  payload: Record<string, unknown>;
};

const EVENT_BATCH_SIZE = 25;
const MAX_ATTEMPTS = 5;

// visits (confirmed live via the diagnose-invoice-schema route, since
// deleted -- Invoice.visits: VisitConnection) is what lets
// syncSingleInvoice below re-link an invoice back to the visit(s) it
// covers. This is the fix for a real gap the Jobber Independence cutover
// left behind: jobber_visits.jobber_invoice_id used to only ever get set
// by syncSingleVisit's own fetch of visit.invoice.id, but that function
// now no-ops for every native visit (see its own source guard below) --
// meaning an invoice created directly in Jobber (bypassing this app)
// could never clear the visit off /invoices' "not yet invoiced" list,
// risking a customer getting double-invoiced. Invoicing is the one area
// deliberately still wired to Jobber post-cutover (see
// processWebhookEvent's own comment on INVOICE_* below), so writing
// jobber_invoice_id here — regardless of the visit's source — is the
// correct exception, not a violation of the native-visit ownership rule.
const INVOICE_QUERY = `
  query GetInvoice($id: EncodedId!) {
    invoice(id: $id) {
      id
      invoiceNumber
      subject
      invoiceStatus
      issuedDate
      dueDate
      total
      client {
        id
        name
      }
      visits(first: 50) {
        nodes {
          id
        }
      }
    }
  }
`;

function normalizeTopic(value: string): string {
  return value.trim().toUpperCase();
}

function cleanText(value: string | null | undefined): string | null {
  const cleaned = value?.trim();

  return cleaned ? cleaned : null;
}

function cleanNumericText(
  value: string | number | null | undefined
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = String(value).trim();
  return text ? text : null;
}

// preferredPropertyId is the staff-picked "current" property (see
// migration 052) for customers with more than one property in Jobber --
// e.g. they moved and the old property is still on file. Null means no
// override has been set, which falls back to the original behavior of
// just taking the first usable property.

async function syncSingleInvoice(jobberInvoiceId: string): Promise<void> {
  const response = await jobberGraphQL<{
    invoice: {
      id: string;
      invoiceNumber: string | number | null;
      subject: string | null;
      invoiceStatus: string | null;
      issuedDate: string | null;
      dueDate: string | null;
      total: number | string | null;
      client: { id: string; name: string | null } | null;
      visits: { nodes: { id: string }[] } | null;
    } | null;
  }>(INVOICE_QUERY, { id: jobberInvoiceId });

  if (response.errors?.length) {
    const message = response.errors
      .map((error) => error.message)
      .filter(Boolean)
      .join(", ");
    throw new Error(
      message || `Unable to load Jobber invoice ${jobberInvoiceId}.`
    );
  }

  const invoice = response.data?.invoice;

  if (!invoice) {
    throw new Error(`Jobber invoice ${jobberInvoiceId} was not found.`);
  }

  const total = Number(invoice.total ?? 0);

  const invoiceRow = {
    jobber_invoice_id: invoice.id,
    jobber_client_id: await resolveCustomerId(invoice.client?.id),
    invoice_number: cleanNumericText(invoice.invoiceNumber),
    customer_name: cleanText(invoice.client?.name),
    subject: cleanText(invoice.subject),
    status: cleanText(invoice.invoiceStatus),
    // Same Phoenix calendar-day conversion the sync routes use; a raw
    // timestamp here lands on the UTC date, a day off for evening issues.
    issue_date: toPhoenixDateString(invoice.issuedDate),
    due_date: toPhoenixDateString(invoice.dueDate),
    total: Number.isNaN(total) ? 0 : total,
    updated_at: new Date().toISOString(),
  };

  const { error: upsertError } = await supabaseServer
    .from("jobber_invoices")
    .upsert(invoiceRow, {
      onConflict: "jobber_invoice_id",
      ignoreDuplicates: false,
    });

  if (upsertError) {
    throw new Error(
      `Unable to save Jobber invoice ${jobberInvoiceId}: ${upsertError.message}`
    );
  }

  // Re-link every visit this invoice covers -- deliberately NOT gated on
  // source (unlike syncSingleCustomer/syncSingleJob/syncSingleVisit's own
  // guards above), since invoicing is still Jobber's job to report post-
  // cutover. Each visit gets its own update rather than a single .in(...)
  // call because they may need different jobber_invoice_id values on a
  // shared invoice (rare, but cheaper to just always do this per-visit
  // than to assume it can't happen).
  const visitIds = (invoice.visits?.nodes ?? []).map((v) => v.id);

  for (const visitId of visitIds) {
    const { error: visitLinkError } = await supabaseServer
      .from("jobber_visits")
      .update({ jobber_invoice_id: invoice.id })
      .eq("jobber_visit_id", visitId);

    if (visitLinkError) {
      console.error(
        `Unable to link invoice ${invoice.id} to visit ${visitId}: ${visitLinkError.message}`
      );
    }
  }
}

async function handleDestroyedInvoice(jobberInvoiceId: string): Promise<void> {
  console.log(
    `Jobber reported deleted invoice ${jobberInvoiceId}. Historical invoice data was retained and marked void.`
  );

  // Keep the row (history, payments and audit trail still point at it) but
  // mark it void so every list, balance and revenue total that already
  // skips void invoices stops counting an invoice that no longer exists in
  // Jobber. Before this, a deleted invoice stayed "Awaiting payment" here
  // forever. Native invoices (native-<uuid>) are this app's own and are
  // never touched by a Jobber event.
  if (!jobberInvoiceId.startsWith("native-")) {
    const { error: voidError } = await supabaseServer
      .from("jobber_invoices")
      .update({ status: "void", balance: 0 })
      .eq("jobber_invoice_id", jobberInvoiceId);

    if (voidError) {
      console.error(
        `Unable to mark destroyed invoice ${jobberInvoiceId} void: ${voidError.message}`
      );
    }
  }

  // Un-link it from any visit that pointed to it -- a voided/deleted
  // invoice means that visit is (once again) not actually invoiced, so it
  // should reappear on /invoices' "not yet invoiced" list rather than
  // staying permanently hidden behind a since-destroyed invoice id.
  const { error } = await supabaseServer
    .from("jobber_visits")
    .update({ jobber_invoice_id: null })
    .eq("jobber_invoice_id", jobberInvoiceId);

  if (error) {
    console.error(
      `Unable to un-link destroyed invoice ${jobberInvoiceId} from its visits: ${error.message}`
    );
  }
}

// Jobber cutover (2026-09): CLIENT_*/JOB_*/VISIT_* webhook events are
// still queued (app/api/jobber/webhook/route.ts's HMAC-verified handler
// doesn't filter by topic — it queues everything), but this app no
// longer wants Jobber writing customers/jobs/visits into it at all, so
// every event in these three groups is now a shared, logged no-op
// instead of a sync. This is the actual write-cutover mechanism (roadmap
// #9) — the source guards inside syncSingleCustomer/syncSingleJob/
// syncSingleVisit above are belt-and-suspenders for the few remaining
// direct callers (setCurrentProperty, the migration audit tool), not
// what stops webhook-driven writes; this switch case is. Marked
// "processed" (not "failed") same as every other handled topic, so a
// still-arriving CLIENT_UPDATE/JOB_UPDATE/VISIT_UPDATE from Jobber never
// piles up retries — Ryan can also unsubscribe these topics entirely in
// Jobber's Developer Center as optional cleanup (plan section, "hand off
// to Ryan"), but leaving them subscribed is harmless either way.
//
// The old per-topic handlers this replaced (handleDestroyedCustomer,
// handleDestroyedJob, handleDestroyedVisit — the last of which used to
// delete the local visit row plus its visit_material_usage/
// visit_equipment_usage) are gone, not just unreached: destroy events for
// these three entities are exactly as much "Jobber writing into this
// app" as create/update ones, so they get the same no-op treatment.
// INVOICE_* is deliberately untouched below — invoicing/payments stay
// wired to Jobber until a later, separate migration.
async function processWebhookEvent(event: WebhookEvent): Promise<void> {
  const topic = normalizeTopic(event.topic);

  switch (topic) {
    case "CLIENT_CREATE":
    case "CLIENT_UPDATE":
    case "CLIENT_DESTROY":
    case "JOB_CREATE":
    case "JOB_UPDATE":
    case "JOB_DESTROY":
    case "VISIT_CREATE":
    case "VISIT_UPDATE":
    case "VISIT_DESTROY": {
      console.log(
        `Ignoring ${topic} webhook (item ${event.jobber_item_id ?? "unknown"}) — Jobber no longer writes customers/jobs/visits into this app.`
      );
      return;
    }

    case "INVOICE_CREATE":
    case "INVOICE_UPDATE": {
      if (!event.jobber_item_id) {
        throw new Error(
          `${topic} webhook did not contain a Jobber invoice ID.`
        );
      }
      await syncSingleInvoice(event.jobber_item_id);
      return;
    }
    case "INVOICE_DESTROY": {
      if (!event.jobber_item_id) {
        throw new Error(
          "INVOICE_DESTROY webhook did not contain a Jobber invoice ID."
        );
      }
      await handleDestroyedInvoice(event.jobber_item_id);
      return;
    }

    default:
      throw new Error(`Unsupported Jobber webhook topic: ${topic}`);
  }
}

export type ProcessPendingWebhookEventsResult = {
  eventsFound: number;
  processed: number;
  failed: number;
};

// Claims and processes up to EVENT_BATCH_SIZE pending webhook events.
// Safe to call concurrently from multiple triggers (the on-demand call
// after each webhook POST, the cron backstop, and the manual "Process
// Now" button) — each event is claimed via a conditional UPDATE ...
// WHERE status = 'pending' (see below), so only one caller ever wins the
// claim for a given event; every other concurrent caller sees zero rows
// affected and skips it instead of double-processing.
//
// This used to be an unconditional update (no WHERE status = 'pending'
// guard, no check on how many rows it actually touched) -- the same bug
// that caused Stripe webhook events to be double-claimed and sent a
// customer two receipts instead of one (see stripeWebhookProcessor.ts's
// processPendingStripeWebhookEvents, fixed the same way). It never
// misfired here in practice only because no handler in
// processWebhookEvent below currently sends a notification -- these are
// all idempotent upserts keyed on the Jobber ID, so a double-claim just
// meant redundant work, not a duplicate email/text. That's an accident
// of what handlers happen to exist today, not a guarantee, so this gets
// the same compare-and-swap fix now rather than waiting for the day a
// notification-sending handler is added here too.
export async function processPendingWebhookEvents(): Promise<ProcessPendingWebhookEventsResult> {
  const { data: pendingEvents, error: pendingEventsError } =
    await supabaseServer
      .from("jobber_webhook_events")
      .select("id, topic, jobber_item_id, status, attempts, payload")
      .eq("status", "pending")
      .lt("attempts", MAX_ATTEMPTS)
      .order("created_at", { ascending: true })
      .limit(EVENT_BATCH_SIZE);

  if (pendingEventsError) {
    throw new Error(
      `Unable to load pending webhook events: ${pendingEventsError.message}`
    );
  }

  const events = (pendingEvents as WebhookEvent[] | null) ?? [];

  let processed = 0;
  let failed = 0;

  for (const event of events) {
    const nextAttempt = Number(event.attempts ?? 0) + 1;

    const { error: processingUpdateError } = await supabaseServer
      .from("jobber_webhook_events")
      .update({
        status: "processing",
        attempts: nextAttempt,
        error_message: null,
      })
      .eq("id", event.id);

    if (processingUpdateError) {
      console.error(
        `Unable to mark webhook ${event.id} as processing:`,
        processingUpdateError
      );

      failed += 1;

      continue;
    }

    try {
      await processWebhookEvent(event);

      const processedAt = new Date().toISOString();

      const { error: processedUpdateError } = await supabaseServer
        .from("jobber_webhook_events")
        .update({
          status: "processed",
          processed_at: processedAt,
          error_message: null,
        })
        .eq("id", event.id);

      if (processedUpdateError) {
        throw new Error(
          `Unable to mark webhook as processed: ${processedUpdateError.message}`
        );
      }

      processed += 1;
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "An unknown webhook processing error occurred.";

      const finalStatus = nextAttempt >= MAX_ATTEMPTS ? "failed" : "pending";

      const { error: failureUpdateError } = await supabaseServer
        .from("jobber_webhook_events")
        .update({
          status: finalStatus,
          error_message: errorMessage,
        })
        .eq("id", event.id);

      if (failureUpdateError) {
        console.error(
          `Unable to record failure for webhook ${event.id}:`,
          failureUpdateError
        );
      }

      console.error(`Jobber webhook ${event.id} failed:`, error);

      failed += 1;
    }
  }

  return {
    eventsFound: events.length,
    processed,
    failed,
  };
}
