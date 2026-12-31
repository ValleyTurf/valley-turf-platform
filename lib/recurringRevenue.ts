// Recurring-revenue (MRR) dashboard -- ROADMAP.md Fresh Ideas #4. See
// app/(platform)/revenue/recurring/page.tsx for the UI this feeds.
//
// "Recurring job" here means the same thing lib/nativeJobs.ts's
// generateUpcomingNativeVisits already means by it: a jobber_jobs row
// with recurrence_frequency set. Everything below reads from that same
// table/columns -- no new schema beyond recurrence_cancelled_at
// (migration 071_add_recurrence_cancelled_at.sql).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";
import { toNumber } from "@/lib/format";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { phoenixToday } from "@/lib/phoenixDate";
import { movesByMonth, realStart, type Mover, type RecurringJob } from "@/lib/recurringRevenueLogic";
import { selectByIds } from "@/lib/selectByIds";

// Average occurrences per calendar month for each cadence -- the
// standard way a subscription-style business normalizes different
// billing frequencies onto one comparable "monthly recurring revenue"
// figure. 52/12 and 26/12 (not 4 and 2) for weekly/biweekly since months
// don't divide evenly into either -- using a flat 4x would systematically
// understate a weekly job's true monthly value.
export const MONTHLY_EQUIVALENT: Record<RecurrenceFrequency, number> = {
  weekly: 52 / 12,
  biweekly: 26 / 12,
  bimonthly: 0.5,
  monthly: 1,
  quarterly: 1 / 3,
  triannual: 0.25,
  semiannual: 1 / 6,
  annual: 1 / 12,
};

export function monthlyEquivalentValue(
  total: number,
  frequency: RecurrenceFrequency
): number {
  return total * MONTHLY_EQUIVALENT[frequency];
}

// The calendar month migration 071 shipped in -- recurrence_cancelled_at
// is only ever populated for a cancellation from this point forward (see
// that migration's header comment), so any month before this one has no
// real Lost figure to report, not a true zero. Fixed, not derived from
// "today" at request time, so a month doesn't silently start being
// reported as "tracked" just because time passed without a code change --
// it's tracked because the column existed and cancelNativeJob was already
// writing to it during that month.
const LOST_MRR_TRACKING_STARTS = "2026-09";

function isRecurrenceFrequency(value: string | null): value is RecurrenceFrequency {
  return (
    value !== null &&
    value in MONTHLY_EQUIVALENT
  );
}

type RecurringJobRow = {
  jobber_job_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  title: string | null;
  total: number | string | null;
  recurrence_frequency: string | null;
  recurrence_anchor_date: string | null;
  recurrence_cancelled_at: string | null;
  job_status: string | null;
};

export type MonthlyRecurringRevenue = {
  month: string; // "YYYY-MM"
  newMrr: number;
  lostMrr: number;
  netMrr: number;
  lostTracked: boolean;
  joined: Mover[];
  left: Mover[];
};

export type RecurringRevenueSummary = {
  currentMrr: number;
  activeRecurringJobs: number;
  months: MonthlyRecurringRevenue[]; // newest first
};

function lastNMonthKeys(n: number): string[] {
  const [year, month] = phoenixToday().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7));
}

export async function getRecurringRevenueSummary(
  monthsBack = 12
): Promise<RecurringRevenueSummary> {
  const { data, error } = await fetchAllRows<RecurringJobRow>((from, to) =>
    supabaseServer
      .from("jobber_jobs")
      .select(
        "jobber_job_id, jobber_client_id, customer_name, title, total, recurrence_frequency, recurrence_anchor_date, recurrence_cancelled_at, job_status"
      )
      .not("recurrence_frequency", "is", null)
      .order("jobber_job_id")
      .range(from, to)
  );

  if (error) {
    throw new Error(`Couldn't load recurring jobs: ${error.message}`);
  }

  const rows = data.filter((job) => isRecurrenceFrequency(job.recurrence_frequency));
  const monthKeys = lastNMonthKeys(monthsBack);
  const windowStart = `${monthKeys[monthKeys.length - 1]}-01`;

  // Only plans that look new need their first visit checked.
  const lookNew = rows.filter((job) => (job.recurrence_anchor_date ?? "") >= windowStart).map((job) => job.jobber_job_id);
  const canceled = rows.flatMap((job) => (job.recurrence_cancelled_at && job.jobber_client_id ? [job.jobber_client_id] : []));
  const [visits, reasons] = await Promise.all([
    selectByIds<{ jobber_job_id: string; start_at: string | null }>("jobber_visits", "jobber_job_id, start_at", "jobber_job_id", lookNew, (query) =>
      query.ilike("visit_status", "completed")
    ),
    selectByIds<{ jobber_client_id: string; permanently_canceled_reason: string | null }>("customers", "jobber_client_id, permanently_canceled_reason", "jobber_client_id", canceled),
  ]);
  if (visits.error) throw new Error(`Couldn't load visits: ${visits.error}`);

  const firstVisit = new Map<string, string>();
  for (const visit of visits.rows) {
    if (!visit.start_at) continue;
    const day = phoenixToday(new Date(visit.start_at));
    const known = firstVisit.get(visit.jobber_job_id);
    if (!known || day < known) firstVisit.set(visit.jobber_job_id, day);
  }
  const reasonById = new Map(reasons.rows.map((customer) => [customer.jobber_client_id, customer.permanently_canceled_reason]));

  const jobs: RecurringJob[] = rows.map((job) => ({
    jobId: job.jobber_job_id,
    clientId: job.jobber_client_id,
    name: job.customer_name ?? "Unnamed Customer",
    title: job.title,
    value: monthlyEquivalentValue(toNumber(job.total), job.recurrence_frequency as RecurrenceFrequency),
    startedOn: realStart(job.recurrence_anchor_date?.slice(0, 10) ?? null, firstVisit.get(job.jobber_job_id) ?? null),
    canceledOn: job.recurrence_cancelled_at ? phoenixToday(new Date(job.recurrence_cancelled_at)) : null,
    active: job.job_status !== "archived" && job.job_status !== "completed",
    cancelReason: (job.jobber_client_id && reasonById.get(job.jobber_client_id)) || null,
  }));

  const moves = movesByMonth(jobs);
  const sum = (movers: Mover[]) => movers.reduce((total, mover) => total + mover.value, 0);

  const months: MonthlyRecurringRevenue[] = monthKeys.map((month) => {
    const lostTracked = month >= LOST_MRR_TRACKING_STARTS;
    const joined = moves.get(month)?.joined ?? [];
    const left = lostTracked ? (moves.get(month)?.left ?? []) : [];
    const newMrr = sum(joined);
    const lostMrr = sum(left);

    return { month, newMrr, lostMrr, netMrr: newMrr - lostMrr, lostTracked, joined, left };
  });

  const active = jobs.filter((job) => job.active);
  return { currentMrr: active.reduce((total, job) => total + job.value, 0), activeRecurringJobs: active.length, months };
}
