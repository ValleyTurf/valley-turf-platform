// Loads the schedule's visits for a date window, fully priced and color
// coded. Shared by the Schedule page and by the phone month list, which
// loads further months as you scroll (schedule/actions.ts's
// loadScheduleMonth). Phoenix is UTC-7 all year, so dates are
// Phoenix-local calendar days.
import "server-only";
import { fetchTagsByClient } from "@/lib/customerTags";
import { supabaseServer } from "@/lib/supabase-server";
import {
  fetchVisitOneTimeChargesForVisits,
  sumOneTimeCharges,
} from "@/lib/visitCharges";
import {
  classifyServiceLabel,
  fetchServiceColorRules,
  type ServiceColorRule,
} from "@/lib/scheduleServiceColors";
import type { AssignableUser, ScheduleVisit } from "@/app/(platform)/schedule/types";
import { ANY_TIME, hasSetTime } from "@/lib/visitTime";

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export type VisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  jobber_client_id: string | null;
  jobber_invoice_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  job_status: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
  duration_minutes: number | string | null;
  confirmed_at: string | null;
  // Migration 085 — replaces (not adds to) this one visit's computed
  // value, same convention as dashboard/page.tsx's resolveVisitValue.
  // Used by Durkin/Mariscal's alternating Full/Maintenance pricing.
  price_override: number | string | null;
};

export type JobRow = {
  jobber_job_id: string;
  total: number | string | null;
};

// The bit of jobber_jobs data buildScheduleVisit actually needs, already
// normalized to a plain number.
export type JobPricing = {
  total: number;
};

// Just enough of jobber_visits to count how many of a job's visits land
// in a given Phoenix-local calendar month — see visitCountByJobMonth.
export type MonthVisitRow = {
  jobber_job_id: string | null;
  start_at: string | null;
};

export type CustomerContact = {
  jobber_client_id: string;
  phone: string | null;
  address_line_1: string | null;
  city: string | null;
  state: string | null;
  gate_code: string | null;
  service_instructions: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
};

export type VisitAssignmentRow = {
  jobber_visit_id: string;
  assigned_user_id: string;
};

export type UserRow = {
  id: string;
  name: string;
};

export function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);

  return Number.isFinite(parsed) ? parsed : 0;
}

export function toNumberOrNull(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// Same idea as getPhoenixToday, but for an arbitrary visit timestamp — used
// to bucket visits into the correct Phoenix-local calendar day for the
// week/month grids. Arizona doesn't observe DST, so this is always -07:00,
// but going through Intl (rather than hardcoding the offset) keeps it
// correct even if that ever changes.
export function phoenixDateKey(iso: string | null): string | null {
  if (!iso) return null;

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";

  return `${year}-${month}-${day}`;
}

// Same as phoenixDateKey but truncated to "YYYY-MM" — the bucket
// visitCountByJobMonth groups by, since a job's total is treated as a
// per-calendar-month amount (see JobPricing's comment).
export function phoenixMonthKey(iso: string | null): string | null {
  const dateKey = phoenixDateKey(iso);
  return dateKey ? dateKey.slice(0, 7) : null;
}

export function formatDateHeading(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatTime(value: string | null): string {
  if (!value) {
    return "Unscheduled";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unscheduled";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function statusMeta(status: string | null): {
  label: string;
  classes: string;
  dot: string;
} {
  const normalized = (status ?? "").toUpperCase();

  if (normalized === "COMPLETED") {
    return {
      label: "Completed",
      classes: "bg-green-100 text-green-800",
      dot: "bg-green-500",
    };
  }

  if (normalized === "LATE") {
    return {
      label: "Late",
      classes: "bg-red-100 text-red-800",
      dot: "bg-red-500",
    };
  }

  if (normalized === "UPCOMING") {
    return {
      label: "Upcoming",
      classes: "bg-blue-100 text-blue-800",
      dot: "bg-blue-500",
    };
  }

  return {
    label: status || "Unknown",
    classes: "bg-gray-100 text-gray-700",
    dot: "bg-gray-400",
  };
}

// Jobber visit titles follow "{Customer} - {Service}" — e.g. "Buttermore -
// Quarterly Turf Cleaning" or "Hensley - Maintenance - Monthly" (the
// service part can itself contain further " - " segments). Stripping off
// just the first " - "-delimited segment recovers the actual service name,
// so every visit for the same service can be grouped and colored together
// regardless of whose visit it is — this is what makes Jobber's own
// calendar color by service rather than by customer.
export function visitServiceLabel(title: string | null): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return "Other";

  const separatorIndex = trimmed.indexOf(" - ");
  if (separatorIndex === -1) return trimmed;

  const service = trimmed.slice(separatorIndex + 3).trim();
  return service || trimmed;
}

// Colors are self-service now (Settings -> Schedule Colors,
// /settings/schedule-colors) -- Ryan (2026-11-09) asked for a menu to
// change which color each service type gets rather than needing a code
// change every time. The NAMED_COLORS palette, the keyword-matching
// rules, and classifyServiceLabel() itself all moved to
// lib/scheduleServiceColors.ts (migration
// 104_schedule_service_colors.sql backs the rules), so this page just
// fetches the current rules once (see the Promise.all below) and
// classifies each visit against them.
export function classifyService(
  rawTitle: string | null,
  rules: ServiceColorRule[]
): { label: string; chip: string; hex: string } {
  const label = visitServiceLabel(rawTitle);
  const { chip, hex } = classifyServiceLabel(label, rules);

  return { label, chip, hex };
}
export function buildScheduleVisit(
  visit: VisitRow,
  contact: CustomerContact | null,
  assignedUsers: AssignableUser[],
  jobPricing: JobPricing | null,
  jobVisitCountThisMonth: number,
  oneTimeChargeTotal: number,
  colorRules: ServiceColorRule[]
): ScheduleVisit {
  const meta = statusMeta(visit.visit_status);
  const address = contact
    ? [contact.address_line_1, contact.city, contact.state]
        .filter(Boolean)
        .join(", ") || null
    : null;

  const dateKey = phoenixDateKey(visit.start_at);
  const { label, chip, hex } = classifyService(visit.title, colorRules);
  const timed = hasSetTime(visit.start_at);
  const timeLabel = visit.start_at && !timed ? ANY_TIME : formatTime(visit.start_at);

  const latitude = contact?.latitude != null ? Number(contact.latitude) : NaN;
  const longitude =
    contact?.longitude != null ? Number(contact.longitude) : NaN;

  // Derived from the visit's own start_at/end_at whenever both exist,
  // NOT the separately-stored duration_minutes column -- that column is
  // written independently at a few different points (Jobber sync's own
  // visit.duration field in jobberWebhookProcessor.ts, and native jobs'
  // flat DEFAULT_VISIT_DURATION_MINUTES in nativeJobs.ts's buildVisitRow,
  // used for every future occurrence a recurring native job generates)
  // and had drifted out of sync with the actual scheduled window on both
  // sides -- confirmed live by Ryan (2026-11-02): Katy Sanchez's actual
  // 3:00-4:30 PM slot (90 min) showed "60 min" (the native default),
  // while Colleen Prock's actual 8:30-9:30 AM slot (60 min) showed
  // "1440 min" (a stale/bad duration_minutes value, whatever wrote it).
  // end_at/start_at are what endTimeLabel/startTimeLabel above are
  // already built from, so deriving duration from the same pair keeps
  // the "X:XX - Y:YY · Z min" line internally consistent by
  // construction instead of trusting a second, independently-written
  // number to agree with it. Only falls back to the stored column for a
  // visit with no end_at at all.
  const startMs = visit.start_at ? new Date(visit.start_at).getTime() : NaN;
  const endMs = visit.end_at ? new Date(visit.end_at).getTime() : NaN;
  const computedDurationMinutes =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.round((endMs - startMs) / 60000)
      : toNumber(visit.duration_minutes);

  return {
    id: visit.jobber_visit_id,
    clientId: visit.jobber_client_id,
    customerName: visit.customer_name || "Unnamed Customer",
    address,
    phone: contact?.phone ?? null,
    dateStr: dateKey ?? "",
    dateHeading: dateKey
      ? formatDateHeading(new Date(`${dateKey}T00:00:00Z`))
      : "Unscheduled",
    dateTimeShort: dateKey
      ? `${formatShortDate(new Date(`${dateKey}T00:00:00Z`))} · ${timeLabel}`
      : timeLabel,
    startTimeLabel: timeLabel,
    endTimeLabel: visit.end_at && timed ? formatTime(visit.end_at) : null,
    // With no time set, start to end is the whole day, not the work.
    durationMinutes: timed ? computedDurationMinutes : 0,
    service: visit.title,
    serviceLabel: label,
    serviceChipClass: chip,
    serviceColorHex: hex,
    statusLabel: meta.label,
    statusClasses: meta.classes,
    statusDotClass: meta.dot,
    confirmed: Boolean(visit.confirmed_at),
    tags: [],
    gateCode: contact?.gate_code ?? null,
    specialInstructions: contact?.service_instructions ?? null,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    startAtIso: visit.start_at,
    endAtIso: visit.end_at,
    assignedUsers,
    jobId: visit.jobber_job_id,
    jobTotal: jobPricing ? jobPricing.total : null,
    jobVisitCountThisMonth,
    // Same precedence as dashboard/page.tsx's resolveVisitValue: a
    // price_override replaces the job-total-split base value outright
    // (Durkin/Mariscal's alternating Full/Maintenance pricing), while a
    // one-time charge (migration 086) always adds on top of whichever
    // base applies. Ryan, 2026-09-27: this page had never read either
    // one, so a one-time charge added from the Manage Job page didn't
    // show up here at all.
    visitPrice: resolveScheduleVisitPrice(
      jobPricing,
      jobVisitCountThisMonth,
      toNumberOrNull(visit.price_override),
      oneTimeChargeTotal
    ),
    oneTimeChargeTotal,
  };
}

export function resolveScheduleVisitPrice(
  jobPricing: JobPricing | null,
  jobVisitCountThisMonth: number,
  priceOverride: number | null,
  oneTimeChargeTotal: number
): number | null {
  if (priceOverride != null) {
    return priceOverride + oneTimeChargeTotal;
  }

  if (jobPricing) {
    const base =
      jobVisitCountThisMonth > 0
        ? jobPricing.total / jobVisitCountThisMonth
        : jobPricing.total;
    return base + oneTimeChargeTotal;
  }

  return oneTimeChargeTotal > 0 ? oneTimeChargeTotal : null;
}

// Every visit already carries its own fair share of its job's total (see
// ScheduleVisit.visitPrice — jobTotal divided by how many of that job's
// visits fall in the same month), so summing visitPrice across any set
// of visits is always correct: a job's several visits add back up to
// exactly jobTotal, and a job with only one visit this month just adds
// its whole total once. No per-job dedup needed here (unlike the
// job-total-based summaries in lib/visitReportFormatting.ts and
// recurring-services/page.tsx, which sum the undivided jobTotal and so
// dedupe by job instead).
export function sumVisitPrices(visits: ScheduleVisit[]): number {
  return visits.reduce((sum, visit) => sum + (visit.visitPrice ?? 0), 0);
}


export async function fetchScheduleVisits(
  queryStartDate: Date,
  queryEndDate: Date
): Promise<{
  enrichedVisits: ScheduleVisit[];
  assignableUsers: AssignableUser[];
  errorMessage: string | null;
}> {
  const queryStart = `${formatDateInput(queryStartDate)}T00:00:00-07:00`;
  const queryEnd = `${formatDateInput(queryEndDate)}T23:59:59-07:00`;

  const [{ data, error }] = await Promise.all([
    supabaseServer
      .from("jobber_visits")
      .select(
        "jobber_visit_id, jobber_job_id, jobber_client_id, jobber_invoice_id, customer_name, job_number, job_status, title, visit_status, start_at, end_at, completed_at, duration_minutes, confirmed_at, price_override"
      )
      // Job canceled directly in Jobber's own UI (not through this app)
      // only fires a job-level webhook — it never touches the visit rows
      // themselves, so without this filter a canceled job's visits sit
      // in jobber_visits forever looking "upcoming." See
      // 051_add_job_status_to_visits.sql. Written as job_status.is.null
      // OR job_status.neq.archived (not a plain .neq()) because a bare
      // <> comparison excludes NULL rows in SQL, which would hide every
      // visit not yet backfilled/synced with a job_status at all.
      //
      // completed_at.not.is.null is the third branch, added after Ryan's
      // report (2026-09-15): a one-off job (an Initial or Returning Full
      // Clean, never recurring) gets closed out and archived in Jobber
      // once it's done and invoiced — completely normal, not a
      // cancellation — and the JOB_UPDATE webhook cascades that
      // job_status='archived' onto its already-completed visit too (see
      // jobberWebhookProcessor.ts's syncSingleJob). Without this branch,
      // that legitimately-completed historical visit would silently drop
      // off the schedule the moment Jobber closed the job, even for past
      // dates — which is exactly what made these one-off jobs look like
      // they were never on the schedule at all. A visit that already
      // happened should always still show, regardless of what its job's
      // status becomes afterward; only a still-upcoming visit on an
      // archived (truly canceled) job should stay hidden.
      .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
      .gte("start_at", queryStart)
      .lte("start_at", queryEnd)
      .order("start_at", { ascending: true }),
  ]);

  const visits = (data ?? []) as VisitRow[];

  const clientIds = Array.from(
    new Set(visits.map((v) => v.jobber_client_id).filter(Boolean))
  ) as string[];

  const visitIds = visits.map((v) => v.jobber_visit_id);

  const jobIds = Array.from(
    new Set(visits.map((v) => v.jobber_job_id).filter(Boolean))
  ) as string[];

  // The month(s) touched by the current view — day/week windows are
  // smaller than a month, so the visits loaded above can't tell us a
  // job's true visit count for the month it's actually billed against.
  // At most this spans two calendar months (a week view straddling a
  // month boundary); for month view it's exactly the one month already
  // loaded. Queried separately from the main visits fetch above because
  // it needs every visit for these jobs in range, not just the ones
  // falling inside the current view's day/week window.
  const jobCountRangeStart = new Date(
    Date.UTC(queryStartDate.getUTCFullYear(), queryStartDate.getUTCMonth(), 1)
  );
  const jobCountRangeEnd = new Date(
    Date.UTC(queryEndDate.getUTCFullYear(), queryEndDate.getUTCMonth() + 1, 0)
  );
  const jobCountRangeStartIso = `${formatDateInput(jobCountRangeStart)}T00:00:00-07:00`;
  const jobCountRangeEndIso = `${formatDateInput(jobCountRangeEnd)}T23:59:59-07:00`;

  const [
    { data: contactsData },
    { data: assignmentsData },
    { data: usersData },
    { data: jobsData },
    { data: monthVisitsData },
    oneTimeChargesByVisit,
    colorRules,
  ] = await Promise.all([
    clientIds.length > 0
      ? supabaseServer
          .from("customers")
          .select(
            "jobber_client_id, phone, address_line_1, city, state, gate_code, service_instructions, latitude, longitude"
          )
          .in("jobber_client_id", clientIds)
      : Promise.resolve({ data: [] as CustomerContact[] }),
    visitIds.length > 0
      ? supabaseServer
          .from("visit_assignments")
          .select("jobber_visit_id, assigned_user_id")
          .in("jobber_visit_id", visitIds)
      : Promise.resolve({ data: [] as VisitAssignmentRow[] }),
    supabaseServer
      .from("users")
      .select("id, name")
      .eq("active", true)
      .order("name", { ascending: true }),
    // Priced off jobber_jobs.total, not anything on jobber_visits itself
    // — see the JobPricing/sumVisitPrices comments above. The
    // schedule's query window is always at most a month, so unlike
    // lib/visitReport.ts's fetchJobsByIds this never needs to batch past
    // Supabase's .in() row limits.
    jobIds.length > 0
      ? supabaseServer
          .from("jobber_jobs")
          .select("jobber_job_id, total")
          .in("jobber_job_id", jobIds)
      : Promise.resolve({ data: [] as JobRow[] }),
    // Every visit for these jobs across the full month(s) above — used
    // only to count visits per (job, month), not rendered directly.
    jobIds.length > 0
      ? supabaseServer
          .from("jobber_visits")
          .select("jobber_job_id, start_at")
          .in("jobber_job_id", jobIds)
          .gte("start_at", jobCountRangeStartIso)
          .lte("start_at", jobCountRangeEndIso)
      : Promise.resolve({ data: [] as MonthVisitRow[] }),
    fetchVisitOneTimeChargesForVisits(visitIds),
    fetchServiceColorRules(),
  ]);

  const contactMap = new Map<string, CustomerContact>(
    ((contactsData ?? []) as CustomerContact[]).map((c) => [
      c.jobber_client_id,
      c,
    ])
  );

  const userNameById = new Map<string, string>(
    ((usersData ?? []) as UserRow[]).map((u) => [u.id, u.name])
  );

  // Multiple assignees per visit (018_visit_assignments_multi.sql) — one
  // array per visit rather than a single {userId, userName}.
  const assignmentMap = new Map<string, AssignableUser[]>();
  for (const row of (assignmentsData ?? []) as VisitAssignmentRow[]) {
    const userName = userNameById.get(row.assigned_user_id);
    if (!userName) continue;

    const list = assignmentMap.get(row.jobber_visit_id) ?? [];
    list.push({ id: row.assigned_user_id, name: userName });
    assignmentMap.set(row.jobber_visit_id, list);
  }

  const assignableUsers: AssignableUser[] = ((usersData ?? []) as UserRow[]).map(
    (u) => ({ id: u.id, name: u.name })
  );

  const jobPricingMap = new Map<string, JobPricing>(
    ((jobsData ?? []) as JobRow[]).map((job) => [
      job.jobber_job_id,
      { total: toNumber(job.total) },
    ])
  );

  // Counts, per job, of how many visits land in each Phoenix-local
  // calendar month — the denominator behind ScheduleVisit.visitPrice.
  // Keyed "{jobId}:{YYYY-MM}" since the same job could show visits from
  // two different months within one week-view query.
  const visitCountByJobMonth = new Map<string, number>();
  for (const row of (monthVisitsData ?? []) as MonthVisitRow[]) {
    const monthKey = phoenixMonthKey(row.start_at);
    if (!row.jobber_job_id || !monthKey) continue;

    const key = `${row.jobber_job_id}:${monthKey}`;
    visitCountByJobMonth.set(key, (visitCountByJobMonth.get(key) ?? 0) + 1);
  }

  const enrichedVisits: ScheduleVisit[] = visits.map((visit) => {
    const monthKey = phoenixMonthKey(visit.start_at);
    const countKey =
      visit.jobber_job_id && monthKey
        ? `${visit.jobber_job_id}:${monthKey}`
        : null;
    // Falls back to 1 (not 0) so a visit whose job somehow didn't come
    // back in the month-visits query — e.g. a data gap — still shows its
    // job's full total rather than dividing by zero.
    const jobVisitCountThisMonth = countKey
      ? visitCountByJobMonth.get(countKey) ?? 1
      : 1;

    return buildScheduleVisit(
      visit,
      visit.jobber_client_id ? contactMap.get(visit.jobber_client_id) ?? null : null,
      assignmentMap.get(visit.jobber_visit_id) ?? [],
      visit.jobber_job_id ? jobPricingMap.get(visit.jobber_job_id) ?? null : null,
      jobVisitCountThisMonth,
      sumOneTimeCharges(oneTimeChargesByVisit.get(visit.jobber_visit_id) ?? []),
      colorRules
    );
  });


  // Customer tags (migration 139), read on their own so the schedule
  // still loads before that migration is run.
  const tagsByClient = await fetchTagsByClient(clientIds);
  for (const visit of enrichedVisits) {
    if (visit.clientId) visit.tags = tagsByClient.get(visit.clientId) ?? [];
  }

  return { enrichedVisits, assignableUsers, errorMessage: error?.message ?? null };
}
