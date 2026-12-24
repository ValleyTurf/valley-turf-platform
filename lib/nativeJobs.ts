// Tier 2 (Jobber Independence Roadmap) — native job/visit creation and
// management, writing directly into jobber_jobs/jobber_visits instead of
// round-tripping through Jobber's jobCreate/jobEdit/visit mutations (see
// lib/jobberJob.ts and lib/jobberVisit.ts's header comments for the
// Jobber-side mutation shapes this replaces). See migration
// 054_add_native_jobs.sql for the schema this writes to, and its header
// comment for why this evolves the existing tables in place rather than
// building a parallel schema.
//
// A row's `source` column ('jobber' | 'native') is the single source of
// truth for which world it belongs to. isNativeId() below is a
// convenience for callers that only have an id string in hand (most of
// them) — every id this file generates is prefixed "native-", which
// Jobber's own opaque base64 ids can never collide with, so branching on
// the prefix and branching on the `source` column agree by construction.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { phoenixToday } from "@/lib/phoenixDate";
import {
  occurrencesInWindow,
  type RecurrenceFrequency,
} from "@/lib/nativeRecurrence";
import { fetchHoldsByClient } from "@/lib/vacationHoldData";
import { isDateHeld } from "@/lib/vacationHoldLogic";

export type { RecurrenceFrequency } from "@/lib/nativeRecurrence";

export type MutationOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export const NATIVE_ID_PREFIX = "native-";

export function isNativeId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(NATIVE_ID_PREFIX);
}

// Jobber cutover (2026-09): the routing decision at the top of every
// function in lib/jobberJob.ts/lib/jobberVisit.ts used to be isNativeId()
// alone -- fine when the only native records were ones this app created
// itself, but wrong once existing Jobber-sourced jobs/visits/customers get
// relabeled source='native' by migration 067 without their id ever
// changing shape (that would require rewriting foreign keys across 13+
// tables -- out of scope, see the migration's header comment). These two
// helpers are the real routing check from here on: fast-path on the id
// prefix first (covers every id this app has ever minted, no DB
// round-trip), then fall back to the source column for a migrated
// Jobber-shaped id. Fail closed (false) on any error or not-found so a
// lookup hiccup falls through to the existing Jobber path rather than
// accidentally treating something as native.
export async function isNativelyManagedJob(
  jobId: string | null | undefined
): Promise<boolean> {
  if (isNativeId(jobId)) {
    return true;
  }

  if (!jobId) {
    return false;
  }

  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select("source")
    .eq("jobber_job_id", jobId)
    .maybeSingle();

  if (error || !data) {
    return false;
  }

  return data.source === "native";
}

export async function isNativelyManagedVisit(
  visitId: string | null | undefined
): Promise<boolean> {
  if (isNativeId(visitId)) {
    return true;
  }

  if (!visitId) {
    return false;
  }

  const { data, error } = await supabaseServer
    .from("jobber_visits")
    .select("source")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (error || !data) {
    return false;
  }

  return data.source === "native";
}

// Exported so lib/nativeCustomers.ts (Tier 4) can mint ids from the exact
// same convention instead of duplicating it -- a native customer id needs
// to be indistinguishable in shape from a native job/visit id, since
// isNativeId() below is shared across all three.
export function generateNativeId(): string {
  return `${NATIVE_ID_PREFIX}${crypto.randomUUID()}`;
}

// Same fixed-offset assumption made throughout this app (schedule/
// actions.ts's toUtcIso, lib/jobberVisit.ts's BUSINESS_TIMEZONE) — Phoenix
// doesn't observe DST, so "-07:00" is always correct, not just usually.
const BUSINESS_UTC_OFFSET = "-07:00";

// A native job/visit created without a specific time needs SOME time to
// land on the calendar at — Jobber-created jobs get whatever a crew
// schedules them at manually; this app's own /jobs/new form only collects
// a date, not a time (see NewJobForm.tsx), so a native job needs a
// sensible default. 8:00 AM matches a typical first-stop-of-the-day
// arrival time for this business; staff can reschedule to a specific time
// afterward exactly like they would any other visit.
const DEFAULT_VISIT_START_TIME = "08:00";
const DEFAULT_VISIT_DURATION_MINUTES = 60;

// How many days of future visits a recurring native job should always
// have generated and sitting on the schedule. Stage 3's cron
// (app/api/jobs/generate-recurring-visits) walks every active native
// recurring job and tops it up to this horizon; createNativeJob below
// does the same for the initial batch at creation time, so a brand-new
// recurring job doesn't have to wait for the next cron tick to show more
// than its first visit.
//
// Was 90 days -- found 2026-09-28 (Ryan, re: Alexis Lytle/Emily Johnson/
// Shannon Stych) to be too short for anything slower than monthly: one
// quarterly interval alone (~91-92 days) already falls just past a
// 90-day window, so any quarterly/triannual/semiannual job's initial
// batch generated exactly one visit -- the anchor date itself -- and
// then sat there until the cron finally got close enough to the next
// occurrence to add it. Raised to 365 (Ryan: "let's show the next
// upcoming year... allows the planning needed for forecasting the next
// year") so every cadence keeps a full year of visits ahead: 12 for
// monthly, 6 for bimonthly, 4 for quarterly, 3 for triannual, 2 for
// semiannual. Deliberately still a rolling window the cron keeps
// topping up to "today + 365," not a one-time bulk generation -- this
// is NOT a return to Jobber's old 5-year-upfront default (see this
// file's header and debug-runaway-recurrence-scan's for why that caused
// this week's other bugs); a job's total generated-visit count stays
// bounded to roughly one year's worth at any point in time.
export const RECURRING_WINDOW_DAYS = 365;

function toUtcRange(
  date: string,
  durationMinutes: number = DEFAULT_VISIT_DURATION_MINUTES
): { startAt: string; endAt: string } {
  const start = new Date(
    `${date}T${DEFAULT_VISIT_START_TIME}:00${BUSINESS_UTC_OFFSET}`
  );
  const end = new Date(start.getTime() + durationMinutes * 60000);

  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

type VisitInsertRow = {
  jobber_visit_id: string;
  jobber_job_id: string;
  jobber_client_id: string;
  jobber_invoice_id: null;
  customer_name: string | null;
  job_number: string;
  job_status: string;
  title: string;
  visit_status: string;
  start_at: string;
  end_at: string;
  completed_at: null;
  duration_minutes: number;
  is_last_scheduled_visit: boolean;
  source: "native";
  updated_at: string;
};

// Full vs. Maintenance monthly titling (roadmap item 19; Ryan,
// 2026-09-27, re Ludeman: "You flipped all of these customers in our
// CRM to have the right jobs in the right months. Don't know why you
// changed it back"). The one-off flip-*-full-months routes
// (2026-09-22) retitled the visit ROWS that existed at the time, but
// never taught the GENERATOR itself about Full/Maintenance months --
// so any later regeneration of a job's future visits (the routine
// top-up cron, or "Update recurring schedule" wiping and recreating
// them) reverted straight back to the job's one flat title, since
// that's all buildVisitRow ever knew how to stamp. This is the
// permanent fix roadmap item 19 called for: every path that generates
// a monthly visit's title now consults the customer's own
// full_cleaning_months (set by the flip routes, read here, never
// written here) and picks Full or Maintenance per occurrence -- so a
// customer who's already been flipped stays correctly labeled no
// matter how their schedule gets regenerated afterward. A customer
// with full_cleaning_months left null (the vast majority -- one-off,
// quarterly, bimonthly, etc. jobs that were never part of this
// convention) is completely unaffected: falls straight through to the
// existing flat-title behavior.
function resolveMonthlyVisitTitle(
  date: string,
  fallbackTitle: string,
  fullCleaningMonths: number[] | null,
  lastName: string | null
): string {
  if (fullCleaningMonths == null || !lastName) return fallbackTitle;

  const month = Number(date.slice(5, 7));
  return fullCleaningMonths.includes(month)
    ? `${lastName} - Full - Monthly`
    : `${lastName} - Maintenance - Monthly`;
}

// Regression found 2026-09-28 (Ryan, re: Alexis Lytle's brand-new job
// getting a visit titled "Lytle - Maintenance - Monthly" despite never
// being part of this convention): the header comment above claimed "a
// customer with full_cleaning_months left null... is completely
// unaffected," on the assumption that an un-flipped customer's column
// reads back as null. It doesn't -- confirmed via a diagnostic route
// that Lytle, and every Johnson, and Stych (none ever touched by any
// flip-*-full-months route: all have service_instructions null) all
// read back full_cleaning_months: [] , not null. That's a database
// default on this schema-drift column, not an application write --
// flip-all-full-months/route.ts is the ONLY code that ever writes this
// column, and only for customers whose service_instructions actually
// matches its own "%full cleaning%" eligibility filter. So an empty
// array is genuinely ambiguous: it means "opted into Maintenance-Only,
// zero Full months" for a customer the flip route actually processed
// (Tillawi/Kamal/Kuszka/Cox/Haynes/Hensley and similar), but means
// "never touched, this is just the column's default" for everyone
// else -- and resolveMonthlyVisitTitle's `== null` check couldn't tell
// the two apart, so it treated every never-flipped customer as if they
// were a Maintenance-Only opt-in, mislabeling their visits on every
// job create/edit or cron regeneration.
//
// Fix: mirror the flip route's own eligibility test. A non-empty array
// can only exist because that route (or one of the earlier per-customer
// ones using the same rule) deliberately wrote it, so it's always
// trusted. An empty array is only trusted when service_instructions
// itself would have made this customer eligible for that route (that's
// exactly how the legitimate Maintenance-Only customers qualify) --
// otherwise it's treated as if it were null, same as before this
// customer was ever touched.
function hasFullCleaningSignal(serviceInstructions: string | null): boolean {
  return typeof serviceInstructions === "string" && /full cleaning/i.test(serviceInstructions);
}

async function fetchCustomerFullCleaningInfo(
  jobberClientId: string
): Promise<{ fullCleaningMonths: number[] | null; lastName: string | null }> {
  const { data } = await supabaseServer
    .from("customers")
    .select("last_name, full_cleaning_months, service_instructions")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  const rawMonths = (data?.full_cleaning_months as number[] | null) ?? null;
  const trusted =
    rawMonths != null &&
    (rawMonths.length > 0 || hasFullCleaningSignal(data?.service_instructions ?? null));

  return {
    fullCleaningMonths: trusted ? rawMonths : null,
    lastName: data?.last_name?.trim() || null,
  };
}

function buildVisitRow(params: {
  jobId: string;
  jobberClientId: string;
  customerName: string | null;
  jobNumber: string;
  title: string;
  date: string;
  isLast: boolean;
  // jobber_jobs.visit_duration_minutes (migration 136), learned from real
  // job timer history on Schedule > Visit Lengths. Default 60.
  durationMinutes?: number | null;
}): VisitInsertRow {
  const durationMinutes = params.durationMinutes ?? DEFAULT_VISIT_DURATION_MINUTES;
  const { startAt, endAt } = toUtcRange(params.date, durationMinutes);

  return {
    jobber_visit_id: generateNativeId(),
    jobber_job_id: params.jobId,
    jobber_client_id: params.jobberClientId,
    jobber_invoice_id: null,
    customer_name: params.customerName,
    job_number: params.jobNumber,
    job_status: "upcoming",
    title: params.title,
    visit_status: "UPCOMING",
    start_at: startAt,
    end_at: endAt,
    completed_at: null,
    duration_minutes: durationMinutes,
    is_last_scheduled_visit: params.isLast,
    source: "native",
    updated_at: new Date().toISOString(),
  };
}

// Each job's learned visit length (migration 136), for generating its
// future visits. Empty until that migration has been run.
export async function fetchJobVisitDurations(jobIds: string[]): Promise<Map<string, number>> {
  const durations = new Map<string, number>();
  if (jobIds.length === 0) return durations;

  for (let i = 0; i < jobIds.length; i += 200) {
    const { data, error } = await supabaseServer
      .from("jobber_jobs")
      .select("jobber_job_id, visit_duration_minutes")
      .in("jobber_job_id", jobIds.slice(i, i + 200));

    if (error) return durations;

    for (const row of data ?? []) {
      const minutes = Number(row.visit_duration_minutes);
      if (row.visit_duration_minutes != null && Number.isFinite(minutes)) {
        durations.set(row.jobber_job_id as string, minutes);
      }
    }
  }

  return durations;
}

// Wraps the next_native_job_number() Postgres function (migration 054) —
// same atomic-counter pattern as lib/invoices.ts's generateInvoiceNumber(),
// just not year-scoped. "N-" prefix keeps these visually distinct from
// Jobber's own plain-integer job numbers at a glance.
async function generateNativeJobNumber(): Promise<MutationOutcome<string>> {
  const { data, error } = await supabaseServer.rpc("next_native_job_number");

  if (error) {
    return { ok: false, error: error.message };
  }

  if (typeof data !== "string" || !data) {
    return { ok: false, error: "Could not generate a job number." };
  }

  return { ok: true, value: data };
}

export type CreateNativeJobParams = {
  jobberClientId: string;
  customerName: string | null;
  title: string;
  instructions?: string | null;
  price?: number | null;
  // Roadmap item 18 -- when a job is created with more than one line
  // item (an add-on from day one), these take priority over `price`
  // above: `total` is the summed line total instead of `price` directly.
  // A 0-1-item array (or omitting this entirely) is the ordinary simple
  // path, unchanged.
  lineItems?: NativeLineItemInput[] | null;
  startDate?: string | null; // YYYY-MM-DD, Phoenix-local
  recurrence?: RecurrenceFrequency | null;
};

// Creates a job (and its first batch of visits) directly in this app's
// own tables — no Jobber round-trip, no waiting on the next sync/webhook
// for the job to become visible. Mirrors createJobberJob's shape (see
// lib/jobberJob.ts) closely enough that app/(platform)/jobs/actions.ts
// barely has to change to call this instead.
export async function createNativeJob(
  params: CreateNativeJobParams
): Promise<MutationOutcome<{ jobId: string; jobNumber: string }>> {
  const {
    jobberClientId,
    customerName,
    title,
    instructions,
    price,
    lineItems,
    startDate,
    recurrence,
  } = params;

  // Roadmap item 18 -- a job created with a real add-on from day one
  // (more than one valid line item) gets `total` set to the summed line
  // total instead of `price`, and the rows themselves inserted below
  // once the job (and its visits) exist. 0-1 items is the ordinary
  // simple path -- `price` alone, unchanged.
  const cleanedLineItems = (lineItems ?? [])
    .map((item) => ({
      name: item.name.trim(),
      unitPrice: item.unitPrice,
      quantity: item.quantity > 0 ? item.quantity : 1,
    }))
    .filter((item) => item.name.length > 0);
  const hasMultipleLineItems = cleanedLineItems.length > 1;
  const lineItemsTotal = hasMultipleLineItems
    ? cleanedLineItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    : null;

  const numberResult = await generateNativeJobNumber();

  if (!numberResult.ok) {
    return numberResult;
  }

  const jobId = generateNativeId();
  const jobNumber = numberResult.value;
  const isRecurring = Boolean(startDate && recurrence);

  // Computed before the insert (rather than after) so the initial batch's
  // last date can be saved as recurrence_generated_through in the same
  // insert -- see migration 054's header comment on that column for why
  // this cursor has to be set up front rather than derived later from
  // whatever visit rows happen to exist.
  const dates = startDate
    ? isRecurring
      ? [
          startDate,
          ...occurrencesInWindow(
            startDate,
            recurrence as RecurrenceFrequency,
            startDate,
            addDays(startDate, RECURRING_WINDOW_DAYS)
          ),
        ]
      : [startDate]
    : [];

  const jobRow = {
    jobber_job_id: jobId,
    jobber_client_id: jobberClientId,
    customer_name: customerName,
    title,
    job_number: jobNumber,
    job_status: "upcoming",
    // Matches Jobber's own ONE_OFF/RECURRING convention (see
    // app/(platform)/dashboard/page.tsx and recurring-services/page.tsx,
    // both of which do `.ilike("job_type", "%recur%")` to detect
    // recurring jobs) so those existing queries keep working unchanged
    // for native jobs too.
    job_type: isRecurring ? "RECURRING" : "ONE_OFF",
    jobber_web_uri: null,
    end_at: null,
    completed_at: null,
    total: hasMultipleLineItems
      ? lineItemsTotal
      : typeof price === "number" && price > 0
        ? price
        : null,
    source: "native",
    instructions: instructions ?? null,
    recurrence_frequency: isRecurring ? recurrence : null,
    recurrence_anchor_date: isRecurring ? startDate : null,
    recurrence_generated_through:
      isRecurring && dates.length > 0 ? dates[dates.length - 1] : null,
    updated_at: new Date().toISOString(),
  };

  const { error: jobError } = await supabaseServer
    .from("jobber_jobs")
    .insert(jobRow);

  if (jobError) {
    return { ok: false, error: `Couldn't create the job: ${jobError.message}` };
  }

  if (dates.length > 0) {
    const { fullCleaningMonths, lastName } =
      await fetchCustomerFullCleaningInfo(jobberClientId);

    const visitRows = dates.map((date, index) =>
      buildVisitRow({
        jobId,
        jobberClientId,
        customerName,
        jobNumber,
        title: resolveMonthlyVisitTitle(date, title, fullCleaningMonths, lastName),
        date,
        isLast: !isRecurring && index === dates.length - 1,
      })
    );

    const { error: visitError } = await supabaseServer
      .from("jobber_visits")
      .insert(visitRows);

    if (visitError) {
      // Best-effort cleanup, same reasoning as lib/invoices.ts's
      // createInvoice() -- a job with no visits and a burned job number
      // is confusing to leave sitting around, and the Supabase JS client
      // has no multi-statement transaction support to fall back on.
      await supabaseServer.from("jobber_jobs").delete().eq("jobber_job_id", jobId);

      return {
        ok: false,
        error: `Job number reserved but visit creation failed: ${visitError.message}`,
      };
    }
  }

  if (hasMultipleLineItems) {
    const rows = cleanedLineItems.map((item, index) => ({
      jobber_job_id: jobId,
      name: item.name,
      unit_price: item.unitPrice,
      quantity: item.quantity,
      sort_order: index,
    }));

    const { error: lineItemsError } = await supabaseServer
      .from("native_job_line_items")
      .insert(rows);

    if (lineItemsError) {
      // Same cleanup reasoning as the visits-failed branch above -- a
      // job whose add-on rows didn't save is confusing to leave sitting
      // around showing the wrong (or no) price.
      await supabaseServer.from("jobber_visits").delete().eq("jobber_job_id", jobId);
      await supabaseServer.from("jobber_jobs").delete().eq("jobber_job_id", jobId);

      return {
        ok: false,
        error: `Job number reserved but saving its line items failed: ${lineItemsError.message}`,
      };
    }
  }

  return { ok: true, value: { jobId, jobNumber } };
}

// Tops up every active (not archived, not one-time-already-visited)
// native recurring job so it always has RECURRING_WINDOW_DAYS of future
// visits generated. Called by the Stage 3 cron
// (app/api/jobs/generate-recurring-visits/route.ts) — see that route for
// the actual schedule this runs on.
//
// "Active" deliberately excludes archived jobs (cancelJob sets
// job_status to 'archived', same status Jobber-sourced cancelled jobs
// use — see migration 051's header comment) so a cancelled recurring
// job stops generating new visits the moment it's cancelled, without
// this function needing its own separate "is this job cancelled" check.
export async function generateUpcomingNativeVisits(): Promise<{
  jobsProcessed: number;
  visitsCreated: number;
  errors: string[];
}> {
  const windowEnd = addDays(
    phoenixToday(),
    RECURRING_WINDOW_DAYS
  );

  const { data: jobs, error: jobsError } = await supabaseServer
    .from("jobber_jobs")
    .select(
      "jobber_job_id, jobber_client_id, customer_name, title, job_number, recurrence_frequency, recurrence_anchor_date, recurrence_generated_through"
    )
    .eq("source", "native")
    // Jobber cutover (2026-09): a brand-new native job only ever carries
    // job_status 'upcoming' or 'archived', so this used to be an exact
    // match. Migration 067 relabels existing Jobber-sourced recurring
    // jobs to source='native' too, and those can carry Jobber's fuller
    // status set (late, today, action_required, requires_invoicing,
    // on_hold, unscheduled, completed) -- excluding just the two
    // "this job is done" statuses (rather than requiring 'upcoming')
    // keeps those migrated jobs topped up with future visits instead of
    // silently going dry the first time their status isn't 'upcoming'.
    .not("job_status", "in", "(archived,completed)")
    .not("recurrence_frequency", "is", null);

  if (jobsError) {
    return {
      jobsProcessed: 0,
      visitsCreated: 0,
      errors: [`Couldn't load native recurring jobs: ${jobsError.message}`],
    };
  }

  // Batch-fetch Full/Maintenance info for every job's customer in one
  // query rather than one per job -- this loop can cover 100+ jobs a
  // run (see debug-runaway-recurrence-scan's 106-job count, 2026-09-27).
  const clientIds = Array.from(
    new Set((jobs ?? []).map((j) => j.jobber_client_id).filter(Boolean))
  );

  // 2026-09-28: this batch pre-fetch used to read full_cleaning_months
  // straight off the row, duplicating fetchCustomerFullCleaningInfo's
  // OLD (buggy) logic instead of calling that helper -- so the fix just
  // added there (don't trust an empty array unless service_instructions
  // itself carries the flip route's own eligibility signal) never
  // covered this call site. Since this is the routine cron -- the exact
  // path that runs when a job's window gets topped up -- leaving this
  // unfixed would have silently re-mislabeled every never-flipped
  // customer's newly-generated visits right back to "<LastName> -
  // Maintenance - Monthly" on the very next run. Applies the same
  // hasFullCleaningSignal() guard here instead of re-deriving it.
  const { data: customerRows } =
    clientIds.length > 0
      ? await supabaseServer
          .from("customers")
          .select("jobber_client_id, last_name, full_cleaning_months, service_instructions")
          .in("jobber_client_id", clientIds)
      : {
          data: [] as {
            jobber_client_id: string;
            last_name: string | null;
            full_cleaning_months: number[] | null;
            service_instructions: string | null;
          }[],
        };

  const fullCleaningInfoByClientId = new Map<
    string,
    { fullCleaningMonths: number[] | null; lastName: string | null }
  >();
  for (const row of customerRows ?? []) {
    const rawMonths = row.full_cleaning_months ?? null;
    const trusted =
      rawMonths != null &&
      (rawMonths.length > 0 || hasFullCleaningSignal(row.service_instructions ?? null));

    fullCleaningInfoByClientId.set(row.jobber_client_id, {
      fullCleaningMonths: trusted ? rawMonths : null,
      lastName: row.last_name?.trim() || null,
    });
  }

  let visitsCreated = 0;
  const errors: string[] = [];

  const durationByJobId = await fetchJobVisitDurations(
    (jobs ?? []).map((j) => j.jobber_job_id as string)
  );

  // Vacation holds (migration 140): dates inside a customer's hold are
  // skipped here, but the cursor still moves past them so they aren't
  // generated later either.
  const holdsByClient = await fetchHoldsByClient(
    phoenixToday(),
    clientIds as string[]
  );

  for (const job of jobs ?? []) {
    if (!job.recurrence_frequency || !job.recurrence_anchor_date) {
      continue;
    }

    // The generator's "afterDate" cursor is recurrence_generated_through
    // (falling back to the anchor date for a job that's never had this
    // function run for it yet), NOT whatever visit rows currently exist.
    // Deliberately not derived from MAX(start_at) of existing visits --
    // skipping a visit deletes its row (see skipJobberVisit's native
    // branch in lib/jobberVisit.ts), so if the furthest-out generated
    // visit happened to be the one staff skipped, deriving the cursor
    // from what's left would make this function think that date was
    // never generated and recreate it right back. See migration 054's
    // header comment on this column for the full reasoning.
    const afterDate = job.recurrence_generated_through ?? job.recurrence_anchor_date;

    const allNewDates = occurrencesInWindow(
      job.recurrence_anchor_date,
      job.recurrence_frequency as RecurrenceFrequency,
      afterDate,
      windowEnd
    );

    if (allNewDates.length === 0) {
      continue;
    }

    const clientHolds = holdsByClient.get(job.jobber_client_id) ?? [];
    const newDates = allNewDates.filter((date) => !isDateHeld(date, clientHolds));

    if (newDates.length === 0) {
      await supabaseServer
        .from("jobber_jobs")
        .update({ recurrence_generated_through: allNewDates[allNewDates.length - 1] })
        .eq("jobber_job_id", job.jobber_job_id);
      continue;
    }

    const fullCleaningInfo = fullCleaningInfoByClientId.get(job.jobber_client_id) ?? {
      fullCleaningMonths: null,
      lastName: null,
    };

    const visitRows = newDates.map((date) =>
      buildVisitRow({
        jobId: job.jobber_job_id,
        jobberClientId: job.jobber_client_id,
        customerName: job.customer_name,
        jobNumber: job.job_number ?? "",
        title: resolveMonthlyVisitTitle(
          date,
          job.title ?? "Service",
          fullCleaningInfo.fullCleaningMonths,
          fullCleaningInfo.lastName
        ),
        date,
        isLast: false,
        durationMinutes: durationByJobId.get(job.jobber_job_id) ?? null,
      })
    );

    const { error: insertError } = await supabaseServer
      .from("jobber_visits")
      .insert(visitRows);

    if (insertError) {
      errors.push(`${job.jobber_job_id}: ${insertError.message}`);
      continue;
    }

    visitsCreated += visitRows.length;

    // Advance the cursor to the last date actually generated this run —
    // deliberately after the insert succeeds, not before, so a failed
    // insert (caught above) doesn't advance the cursor past visits that
    // don't actually exist.
    await supabaseServer
      .from("jobber_jobs")
      .update({ recurrence_generated_through: allNewDates[allNewDates.length - 1] })
      .eq("jobber_job_id", job.jobber_job_id);
  }

  return { jobsProcessed: (jobs ?? []).length, visitsCreated, errors };
}

// Vacation hold (migration 140): a customer's active recurring native
// jobs -- the ones a hold pauses.
export async function listRecurringNativeJobsForClient(jobberClientId: string): Promise<
  MutationOutcome<
    {
      jobId: string;
      customerName: string | null;
      title: string | null;
      jobNumber: string | null;
      frequency: RecurrenceFrequency;
      anchorDate: string;
      generatedThrough: string | null;
    }[]
  >
> {
  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select(
      "jobber_job_id, customer_name, title, job_number, recurrence_frequency, recurrence_anchor_date, recurrence_generated_through"
    )
    .eq("jobber_client_id", jobberClientId)
    .eq("source", "native")
    .not("job_status", "in", "(archived,completed)")
    .not("recurrence_frequency", "is", null);

  if (error) return { ok: false, error: error.message };

  return {
    ok: true,
    value: (data ?? [])
      .filter((row) => row.recurrence_frequency && row.recurrence_anchor_date)
      .map((row) => ({
        jobId: row.jobber_job_id as string,
        customerName: (row.customer_name as string | null) ?? null,
        title: (row.title as string | null) ?? null,
        jobNumber: (row.job_number as string | null) ?? null,
        frequency: row.recurrence_frequency as RecurrenceFrequency,
        anchorDate: row.recurrence_anchor_date as string,
        generatedThrough: (row.recurrence_generated_through as string | null) ?? null,
      })),
  };
}

// Puts a recurring job's visits back on its normal cadence between two
// days (inclusive) -- used when a vacation hold is ended early or
// deleted. Only dates the generator has already reached are filled
// (later ones it will make on its own), and a day that already has a
// visit for the job is left alone.
export async function restoreRecurringVisits(
  jobberClientId: string,
  fromDate: string,
  toDate: string
): Promise<MutationOutcome<number>> {
  const jobs = await listRecurringNativeJobsForClient(jobberClientId);
  if (!jobs.ok) return jobs;
  if (jobs.value.length === 0 || toDate < fromDate) return { ok: true, value: 0 };

  const fullCleaningInfo = await fetchCustomerFullCleaningInfo(jobberClientId);
  const durationByJobId = await fetchJobVisitDurations(jobs.value.map((job) => job.jobId));
  let created = 0;

  for (const job of jobs.value) {
    const through = job.generatedThrough && job.generatedThrough < toDate ? job.generatedThrough : toDate;
    const dates = occurrencesInWindow(job.anchorDate, job.frequency, addDays(fromDate, -1), through);
    if (dates.length === 0) continue;

    const { data: existing, error: existingError } = await supabaseServer
      .from("jobber_visits")
      .select("start_at")
      .eq("jobber_job_id", job.jobId)
      .gte("start_at", `${dates[0]}T00:00:00${BUSINESS_UTC_OFFSET}`)
      .lt("start_at", `${addDays(dates[dates.length - 1], 1)}T00:00:00${BUSINESS_UTC_OFFSET}`);

    if (existingError) return { ok: false, error: existingError.message };

    const taken = new Set(
      (existing ?? []).map((row) =>
        new Date(new Date(row.start_at as string).getTime() - 7 * 3600000).toISOString().slice(0, 10)
      )
    );

    const rows = dates
      .filter((date) => !taken.has(date))
      .map((date) =>
        buildVisitRow({
          jobId: job.jobId,
          jobberClientId,
          customerName: job.customerName,
          jobNumber: job.jobNumber ?? "",
          title: resolveMonthlyVisitTitle(
            date,
            job.title ?? "Service",
            fullCleaningInfo.fullCleaningMonths,
            fullCleaningInfo.lastName
          ),
          date,
          isLast: false,
          durationMinutes: durationByJobId.get(job.jobId) ?? null,
        })
      );

    if (rows.length === 0) continue;

    const { error: insertError } = await supabaseServer.from("jobber_visits").insert(rows);
    if (insertError) return { ok: false, error: insertError.message };
    created += rows.length;
  }

  return { ok: true, value: created };
}

// ---------------------------------------------------------------------
// Management: edit / price / cancel / reopen, and the visit-level
// reschedule / skip / complete equivalents. lib/jobberJob.ts and
// lib/jobberVisit.ts call into these when they see a native id, so every
// existing call site (Manage Job UI, VisitDetailModal, schedule
// drag-and-drop, My Day) keeps working completely unchanged.
// ---------------------------------------------------------------------

export type NativeJobDetails = {
  id: string;
  jobNumber: string | null;
  title: string | null;
  instructions: string | null;
  jobStatus: string | null;
  lineItems: {
    id: string;
    name: string | null;
    unitPrice: number | null;
    details: string | null;
  }[];
};

export async function fetchNativeJobDetails(
  jobId: string
): Promise<NativeJobDetails | null> {
  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select("jobber_job_id, job_number, title, instructions, job_status, total")
    .eq("jobber_job_id", jobId)
    .eq("source", "native")
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  // Roadmap item 18 (native multi-line-item jobs) -- a job that
  // genuinely has more than one line item (an add-on layered on the
  // regular cleaning) has real rows here; see migration
  // 077_add_native_job_line_items.sql's header comment for the hybrid
  // design (most jobs never get rows here and keep using `total` alone
  // below, unchanged).
  const { data: lineItemRows } = await supabaseServer
    .from("native_job_line_items")
    .select("id, name, unit_price")
    .eq("jobber_job_id", jobId)
    .order("sort_order", { ascending: true });

  return {
    id: data.jobber_job_id,
    jobNumber: data.job_number,
    title: data.title,
    instructions: data.instructions,
    jobStatus: data.job_status,
    lineItems:
      lineItemRows && lineItemRows.length > 0
        ? lineItemRows.map((row) => ({
            id: row.id,
            name: row.name,
            unitPrice: row.unit_price != null ? Number(row.unit_price) : null,
            details: null,
          }))
        : // Synthesizes the single-line-item shape fetchJobDetails()
          // returns for Jobber jobs (see lib/jobberJob.ts) -- a job with
          // no real add-on just has the one `total` column, but
          // ManageJobForm.tsx/NewJobForm.tsx read lineItems[0].unitPrice,
          // so this keeps that simple path working unmodified.
          data.total != null
          ? [
              {
                id: `${data.jobber_job_id}-price`,
                name: data.title,
                unitPrice: Number(data.total),
                details: null,
              },
            ]
          : [],
  };
}

export async function editNativeJob(params: {
  jobId: string;
  title?: string | null;
  instructions?: string | null;
  startDate?: string | null;
  recurrence?: RecurrenceFrequency | null;
  updateSchedule?: boolean;
}): Promise<MutationOutcome<{ jobId: string }>> {
  const { jobId, title, instructions, startDate, recurrence, updateSchedule } =
    params;

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (title) {
    updates.title = title;
  }

  if (instructions !== undefined) {
    updates.instructions = instructions ?? "";
  }

  // Computed up front (same reasoning as createNativeJob above) so the
  // new batch's last date can be saved as recurrence_generated_through in
  // the same update as everything else, rather than in a second write.
  const newSchedule = updateSchedule && startDate;
  const isRecurring = newSchedule ? Boolean(recurrence) : false;
  const newDates = newSchedule
    ? isRecurring
      ? [
          startDate as string,
          ...occurrencesInWindow(
            startDate as string,
            recurrence as RecurrenceFrequency,
            startDate as string,
            addDays(startDate as string, RECURRING_WINDOW_DAYS)
          ),
        ]
      : [startDate as string]
    : [];

  if (newSchedule) {
    updates.recurrence_frequency = isRecurring ? recurrence : null;
    updates.recurrence_anchor_date = isRecurring ? startDate : null;
    updates.recurrence_generated_through =
      isRecurring && newDates.length > 0 ? newDates[newDates.length - 1] : null;
    updates.job_type = isRecurring ? "RECURRING" : "ONE_OFF";
  }

  if (Object.keys(updates).length === 1) {
    // Only updated_at got set -- nothing the caller actually asked to
    // change, same "nothing to update" guard editJobberJob has.
    return { ok: false, error: "Nothing to update." };
  }

  const { error } = await supabaseServer
    .from("jobber_jobs")
    .update(updates)
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (error) {
    return { ok: false, error: error.message };
  }

  // Visit titles are snapshotted onto jobber_visits at generation time
  // (buildVisitRow) rather than read live from jobber_jobs.title, so a
  // plain title edit here — the common case: fixing a typo, or matching
  // the schedule's "{Customer} - {Service}" color-coding convention (see
  // app/(platform)/schedule/page.tsx's classifyService) — would
  // otherwise never reach the visits actually shown on the schedule.
  // Ryan's report (2026-09-15): renamed a job's title expecting the
  // schedule color to update, and it didn't, for exactly this reason.
  // Synced unconditionally whenever a title was provided, independent of
  // whether the schedule itself is also being changed below — a title
  // fix shouldn't require touching (and risking) the recurrence cadence
  // just to take effect. Only not-yet-completed visits: a finished
  // visit's title is history, not something a later rename should
  // rewrite.
  //
  // This used to stamp the SAME flat title onto every not-yet-completed
  // visit -- a second, independent way to silently wipe out a
  // customer's Full/Maintenance alternation, distinct from (and missed
  // by) the "Update recurring schedule" fix below: this one fires on
  // ANY title save, whether or not the schedule toggle is touched.
  // Ryan, 2026-09-27, re Mariscal: "got defaulted back to Monthly
  // Maintenance Plan also" -- with no schedule change involved, this
  // plain-title-edit path is the only one that could have done it. Now
  // resolves each not-yet-completed visit's title individually against
  // the customer's own full_cleaning_months, same as every other
  // generation/sync path; a customer outside the convention (the vast
  // majority) still just gets the one flat title on every visit,
  // exactly as before.
  if (title) {
    const { data: jobForTitleSync } = await supabaseServer
      .from("jobber_jobs")
      .select("jobber_client_id")
      .eq("jobber_job_id", jobId)
      .maybeSingle();

    const { data: visitsToRetitle } = await supabaseServer
      .from("jobber_visits")
      .select("jobber_visit_id, start_at")
      .eq("jobber_job_id", jobId)
      .eq("source", "native")
      .is("completed_at", null);

    const { fullCleaningMonths, lastName } = jobForTitleSync?.jobber_client_id
      ? await fetchCustomerFullCleaningInfo(jobForTitleSync.jobber_client_id)
      : { fullCleaningMonths: null, lastName: null };

    const visitIdsByResolvedTitle = new Map<string, string[]>();
    for (const v of visitsToRetitle ?? []) {
      const resolvedTitle = resolveMonthlyVisitTitle(
        v.start_at ?? "",
        title,
        fullCleaningMonths,
        lastName
      );
      const ids = visitIdsByResolvedTitle.get(resolvedTitle) ?? [];
      ids.push(v.jobber_visit_id);
      visitIdsByResolvedTitle.set(resolvedTitle, ids);
    }

    const titleSyncNowIso = new Date().toISOString();
    await Promise.all(
      Array.from(visitIdsByResolvedTitle.entries()).map(([resolvedTitle, ids]) =>
        supabaseServer
          .from("jobber_visits")
          .update({ title: resolvedTitle, updated_at: titleSyncNowIso })
          .in("jobber_visit_id", ids)
      )
    );
  }

  // A schedule change on a recurring job means the old future visits
  // (generated against the old cadence/anchor) are stale. Same
  // conceptual tradeoff Jobber's own jobEdit makes (this app has no
  // reliable way to know which not-yet-happened visits are "the same
  // occurrence, just moved" vs "should no longer exist"), so this clears
  // every not-yet-happened native visit for the job and lets the
  // generator (or the initial-batch logic below) repopulate from the new
  // schedule on its next run.
  if (newSchedule) {
    const nowIso = new Date().toISOString();

    await supabaseServer
      .from("jobber_visits")
      .delete()
      .eq("jobber_job_id", jobId)
      .eq("source", "native")
      .is("completed_at", null)
      .gt("start_at", nowIso);

    const { data: jobRow } = await supabaseServer
      .from("jobber_jobs")
      .select("jobber_client_id, customer_name, title, job_number")
      .eq("jobber_job_id", jobId)
      .maybeSingle();

    if (jobRow) {
      // This is exactly the path that silently reverted Ludeman's (and
      // presumably others') Full/Maintenance titling back to the job's
      // flat title (Ryan, 2026-09-27) -- "Update recurring schedule"
      // wipes every future visit and rebuilds them from scratch, so it
      // needs the same Full/Maintenance resolution as the other two
      // generation paths above, not just the job's bare title.
      const { fullCleaningMonths, lastName } = await fetchCustomerFullCleaningInfo(
        jobRow.jobber_client_id
      );
      const baseTitle = jobRow.title ?? title ?? "Service";
      const jobDuration = (await fetchJobVisitDurations([jobId])).get(jobId) ?? null;

      const visitRows = newDates.map((date, index) =>
        buildVisitRow({
          jobId,
          jobberClientId: jobRow.jobber_client_id,
          customerName: jobRow.customer_name,
          jobNumber: jobRow.job_number ?? "",
          title: resolveMonthlyVisitTitle(date, baseTitle, fullCleaningMonths, lastName),
          date,
          isLast: !isRecurring && index === newDates.length - 1,
          durationMinutes: jobDuration,
        })
      );

      await supabaseServer.from("jobber_visits").insert(visitRows);
    }
  }

  return { ok: true, value: { jobId } };
}

export type NativeLineItemInput = {
  name: string;
  unitPrice: number;
  quantity: number;
};

// Roadmap item 18 (native multi-line-item jobs). Single entry point for
// saving a native job's price, whether that's still just one flat number
// or a real add-on breakdown:
//   - 0-1 items: the simple, by-far-most-common path -- no rows in
//     native_job_line_items (deleting any that exist, e.g. an add-on
//     that got removed), `total` set directly. Identical behavior to
//     what setNativeJobPrice used to do on its own.
//   - >1 items: replaces every row for this job (delete + insert) and
//     sets `total` to the summed line total (unit_price * quantity per
//     row) -- every existing reader of `total` (MRR, job costing, the
//     jobs list, invoicing) keeps working unchanged, since it's still
//     one flat number that happens to be kept in sync here.
// The Supabase JS client has no multi-statement transaction support
// (same limitation createNativeJob's own comment notes), so a failure
// between the delete and the insert can leave a job with no line items
// for a moment -- acceptable here since the caller (ManageJobForm) shows
// any error and the next save retries the same all-or-nothing write.
export async function setNativeJobLineItems(
  jobId: string,
  items: NativeLineItemInput[]
): Promise<MutationOutcome<null>> {
  const cleaned = items
    .map((item) => ({
      name: item.name.trim(),
      unitPrice: item.unitPrice,
      quantity: item.quantity > 0 ? item.quantity : 1,
    }))
    .filter((item) => item.name.length > 0);

  if (cleaned.length <= 1) {
    const { error: deleteError } = await supabaseServer
      .from("native_job_line_items")
      .delete()
      .eq("jobber_job_id", jobId);

    if (deleteError) {
      return { ok: false, error: deleteError.message };
    }

    const { error } = await supabaseServer
      .from("jobber_jobs")
      .update({
        total: cleaned[0]?.unitPrice ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("jobber_job_id", jobId)
      .eq("source", "native");

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, value: null };
  }

  const total = cleaned.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  const { error: deleteError } = await supabaseServer
    .from("native_job_line_items")
    .delete()
    .eq("jobber_job_id", jobId);

  if (deleteError) {
    return { ok: false, error: deleteError.message };
  }

  const rows = cleaned.map((item, index) => ({
    jobber_job_id: jobId,
    name: item.name,
    unit_price: item.unitPrice,
    quantity: item.quantity,
    sort_order: index,
  }));

  const { error: insertError } = await supabaseServer
    .from("native_job_line_items")
    .insert(rows);

  if (insertError) {
    return { ok: false, error: insertError.message };
  }

  const { error: totalError } = await supabaseServer
    .from("jobber_jobs")
    .update({ total, updated_at: new Date().toISOString() })
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (totalError) {
    return { ok: false, error: totalError.message };
  }

  return { ok: true, value: null };
}

// Thin wrapper kept for every existing single-price caller (createJob's
// simple path, etc.) -- see setNativeJobLineItems above for the real
// (multi-item-aware) implementation this delegates to.
export async function setNativeJobPrice(
  jobId: string,
  price: number
): Promise<MutationOutcome<null>> {
  return setNativeJobLineItems(jobId, [
    { name: "Service", unitPrice: price, quantity: 1 },
  ]);
}

// Same semantics as cancelJobberJob (lib/jobberJob.ts):
// COMPLETE_PAST_DESTROY_FUTURE -- past/completed visits stay exactly as
// they are, every not-yet-happened visit is removed, and the job itself
// stops generating new ones (job_status: 'archived' is the same status
// this app already filters out of schedule/my-day/crew-status for
// Jobber-cancelled jobs -- see migration 051 -- so reusing it here means
// zero changes needed to any of those filters for native jobs to be
// treated identically).
export async function cancelNativeJob(
  jobId: string
): Promise<MutationOutcome<null>> {
  const nowIso = new Date().toISOString();

  const { error: jobError } = await supabaseServer
    .from("jobber_jobs")
    // recurrence_cancelled_at (migration
    // 071_add_recurrence_cancelled_at.sql) powers Lost MRR by month on
    // /revenue/recurring -- see lib/recurringRevenue.ts. Set unconditionally
    // (not just for recurring jobs) since it's simply "when this job was
    // cancelled," true regardless of cadence -- lib/recurringRevenue.ts is
    // the one place that only reads it for jobs with a recurrence_frequency.
    .update({ job_status: "archived", updated_at: nowIso, recurrence_cancelled_at: nowIso })
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (jobError) {
    return { ok: false, error: jobError.message };
  }

  // Future visits that are already on an invoice -- for a pay-ahead
  // customer, already paid for. They're about to be deleted, so leave
  // the same kind of audit row the Skip button does; the daily digest
  // (lib/autopayPrepay.ts's listSkippedInvoicedVisits) reads those to
  // flag money taken for a visit that now won't happen. Best-effort:
  // never blocks the cancellation.
  const { data: invoicedVisits } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_job_id, start_at, title, customer_name, jobber_invoice_id")
    .eq("jobber_job_id", jobId)
    .eq("source", "native")
    .is("completed_at", null)
    .gt("start_at", nowIso)
    .not("jobber_invoice_id", "is", null);

  const { error: visitError } = await supabaseServer
    .from("jobber_visits")
    .delete()
    .eq("jobber_job_id", jobId)
    .eq("source", "native")
    .is("completed_at", null)
    .gt("start_at", nowIso);

  if (visitError) {
    return { ok: false, error: visitError.message };
  }

  if (invoicedVisits && invoicedVisits.length > 0) {
    const { error: auditError } = await supabaseServer.from("audit_log").insert(
      invoicedVisits.map((visit) => ({
        actor_name: "System",
        action: "delete",
        entity_type: "visit",
        entity_id: visit.jobber_visit_id as string,
        entity_label: "Job cancelled",
        changes: {
          jobber_job_id: { before: visit.jobber_job_id, after: null },
          start_at: { before: visit.start_at, after: null },
          title: { before: visit.title, after: null },
          customer_name: { before: visit.customer_name, after: null },
          jobber_invoice_id: { before: visit.jobber_invoice_id, after: null },
        },
      }))
    );

    if (auditError) {
      console.error("Couldn't record invoiced visits removed by cancellation:", auditError.message);
    }
  }

  return { ok: true, value: null };
}

// Reopening alone does not regenerate a recurring schedule -- same
// documented limitation as reopenJobberJob, for the same reason: the
// future visits cancelNativeJob deleted are gone for good, so a real
// recurring plan needs editNativeJob (the "Update recurring schedule"
// toggle in ManageJobForm.tsx) afterward to set a fresh one. Flipping
// job_status back to 'upcoming' alone is enough to make the job visible
// again everywhere it was filtered out from.
export async function reopenNativeJob(
  jobId: string
): Promise<MutationOutcome<null>> {
  const { error } = await supabaseServer
    .from("jobber_jobs")
    // Un-cancels -- clear recurrence_cancelled_at too, so a job that was
    // briefly archived and reopened doesn't still count against that
    // month's Lost MRR on /revenue/recurring (lib/recurringRevenue.ts).
    .update({
      job_status: "upcoming",
      updated_at: new Date().toISOString(),
      recurrence_cancelled_at: null,
    })
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, value: null };
}

// Ryan (2026-10-08): "When I complete a job such as Clark Stokes today,
// if it is a one time job, can the job close out rather than staying as
// an open job? If it is recurring of course I would want it to stay
// open." Called from completeVisit (my-day/actions.ts) right after a
// native visit is marked complete, and from the one-time cleanup route
// (app/api/jobs/backfill-close-completed-one-off/route.ts) for jobs that
// finished before this existed. Scoped to native jobs only (source =
// "native") -- a Jobber-sourced one-off job used to auto-archive on
// Jobber's own side the instant it was completed/invoiced (see
// lib/dailyDigest.ts's isUnpaidInvoiceStatus comment), but that was
// Jobber's behavior, not this app's, and every job created since the
// Sept 2026 cutover is native -- so native is the gap that's actually
// open today.
//
// Reuses job_status = "archived" (Ryan's choice, 2026-10-08) rather than
// a new "completed" status -- every Open Jobs filter across the app
// (jobs/page.tsx, customers/[id]/page.tsx, dashboard/page.tsx,
// schedule/page.tsx, my-day/page.tsx, crew-status/page.tsx,
// recurring-services/page.tsx) already excludes archived jobs, so
// nothing else needs to change for a closed one-off job to disappear
// from every one of those lists. Deliberately does NOT set
// recurrence_cancelled_at the way cancelNativeJob does -- that column
// means "this recurring service was cancelled" (lib/recurringRevenue.ts's
// Lost MRR reads it), and a one-off job finishing on schedule is the
// opposite of a cancellation, not a special case of it.
//
// Split into a read-only eligibility check plus the actual write so the
// dry-run cleanup route can report what WOULD close without writing
// anything, using the exact same logic the real-time trigger uses.
export type OneOffJobCloseEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

export async function checkOneOffJobCloseEligibility(
  jobId: string
): Promise<OneOffJobCloseEligibility> {
  const { data: job, error: jobError } = await supabaseServer
    .from("jobber_jobs")
    .select("job_type, job_status")
    .eq("jobber_job_id", jobId)
    .eq("source", "native")
    .maybeSingle();

  if (jobError) {
    return { eligible: false, reason: `Job lookup failed: ${jobError.message}` };
  }

  if (!job) {
    return { eligible: false, reason: "Not a native job." };
  }

  if (job.job_type !== "ONE_OFF") {
    return { eligible: false, reason: "Not a one-off job (recurring jobs stay open)." };
  }

  if ((job.job_status ?? "").toLowerCase() === "archived") {
    return { eligible: false, reason: "Already archived." };
  }

  // A one-off native job only ever has exactly one visit at creation
  // time (see createNativeJob above: `dates = isRecurring ? [...] :
  // [startDate]`, one date in, one visit out) -- but two real cases
  // this session surfaced mean that invariant can't just be assumed:
  //
  // 1. Gavin Anderson's job (#1293) was created with no startDate, so
  //    it got ZERO visits ever -- "zero incomplete visits" was
  //    trivially true for it despite no work ever having happened.
  //    Fixed by requiring at least one visit to exist at all, not just
  //    zero incomplete ones.
  //
  // 2. Alexis Lytle's job (#1295) has a real future visit that this
  //    check was missing entirely, because the old query filtered the
  //    visit on `source = 'native'`. `jobber_visits.source` defaults to
  //    'jobber' (migration 054) and syncSingleVisit's webhook upsert
  //    (lib/jobberWebhookProcessor.ts) never sets `source` on an
  //    INSERT -- so a brand-new visit synced in from Jobber for an
  //    already-cutover (source='native') job lands with
  //    source='jobber' by default, even though its parent job is
  //    native. That silently excluded a real, still-incomplete visit
  //    from the count below. Fixed by dropping the source filter on
  //    this query entirely -- the job's own native-ness is already
  //    established by the lookup above, and any visit under it, from
  //    either source, represents real outstanding work.
  const { count: totalVisitCount, error: totalCountError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id", { count: "exact", head: true })
    .eq("jobber_job_id", jobId);

  if (totalCountError) {
    return { eligible: false, reason: `Visit check failed: ${totalCountError.message}` };
  }

  if ((totalVisitCount ?? 0) === 0) {
    return { eligible: false, reason: "No visit has ever been scheduled for this job." };
  }

  const { count: incompleteCount, error: incompleteCountError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id", { count: "exact", head: true })
    .eq("jobber_job_id", jobId)
    .is("completed_at", null);

  if (incompleteCountError) {
    return { eligible: false, reason: `Visit check failed: ${incompleteCountError.message}` };
  }

  if ((incompleteCount ?? 0) > 0) {
    return { eligible: false, reason: "Still has an incomplete visit." };
  }

  return { eligible: true };
}

export async function closeOneOffJobIfComplete(
  jobId: string
): Promise<MutationOutcome<{ closed: boolean; reason?: string }>> {
  const eligibility = await checkOneOffJobCloseEligibility(jobId);

  if (!eligibility.eligible) {
    return { ok: true, value: { closed: false, reason: eligibility.reason } };
  }

  const nowIso = new Date().toISOString();

  const { error: closeError } = await supabaseServer
    .from("jobber_jobs")
    .update({ job_status: "archived", updated_at: nowIso })
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (closeError) {
    return { ok: false, error: closeError.message };
  }

  // Cascade onto the visit row too -- /schedule, /my-day, and
  // /crew-status all read job_status directly off jobber_visits rather
  // than joining jobber_jobs (see lib/jobberWebhookProcessor.ts's
  // syncSingleJob, the only other place that cascades this, for why:
  // without it those pages would keep showing a just-closed job's visit
  // as open even though jobber_jobs itself now says archived).
  const { error: cascadeError } = await supabaseServer
    .from("jobber_visits")
    .update({ job_status: "archived" })
    .eq("jobber_job_id", jobId)
    .eq("source", "native");

  if (cascadeError) {
    return { ok: false, error: `Job archived but visit cascade failed: ${cascadeError.message}` };
  }

  return { ok: true, value: { closed: true } };
}

// Visit-level reschedule/skip/complete deliberately do NOT touch
// jobber_visits themselves -- unlike the job-level functions above, the
// calling action files (schedule/actions.ts's rescheduleVisit/skipVisit,
// my-day/actions.ts's completeVisit) already write the local mirror
// themselves after their Jobber-mutation call succeeds (that's true for
// EVERY visit, Jobber-sourced or native -- see those files' own header
// comments). So the native branch inside lib/jobberVisit.ts's exported
// functions just needs to skip the Jobber API call and report success --
// the existing local write in the action file does the rest, unchanged.
// No native-specific visit functions are needed here for that reason.
