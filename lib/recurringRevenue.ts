// What recurring plans bring in a month, and who joined and left, for
// app/(platform)/revenue/recurring/page.tsx, the CFO memo and the What-If
// Planner. The rules are in lib/recurringRevenueLogic.ts.
import "server-only";
import { churnReasonLabel } from "@/lib/deactivation";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toNumber } from "@/lib/format";
import { isFinished } from "@/lib/jobListLogic";
import { phoenixToday } from "@/lib/phoenixDate";
import {
  frequencyFromTitle,
  isFrequency,
  monthlyValue,
  movesByMonth,
  planStart,
  specialPrices,
  type Mover,
  type Plan,
} from "@/lib/recurringRevenueLogic";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

type JobRow = {
  jobber_job_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  title: string | null;
  total: number | string | null;
  job_type: string | null;
  job_status: string | null;
  recurrence_frequency: string | null;
  recurrence_anchor_date: string | null;
  recurrence_cancelled_at: string | null;
};
type VisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  start_at: string | null;
  visit_status: string | null;
  completed_at: string | null;
  price_override: number | string | null;
};
type VisitDay = { day: string; done: boolean; priceOverride: number | null };

export type Leaver = Mover & { reason: string | null };
export type MonthlyRecurringRevenue = {
  month: string; // "YYYY-MM"
  newMrr: number;
  lostMrr: number;
  netMrr: number;
  joined: Mover[];
  left: Leaver[];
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

const phoenixDay = (timestamp: string) => phoenixToday(new Date(timestamp));

export async function getRecurringRevenueSummary(monthsBack = 12): Promise<RecurringRevenueSummary> {
  const [jobs, visits] = await Promise.all([
    fetchAllRows<JobRow>((from, to) =>
      supabaseServer
        .from("jobber_jobs")
        .select(
          "jobber_job_id, jobber_client_id, customer_name, title, total, job_type, job_status, recurrence_frequency, recurrence_anchor_date, recurrence_cancelled_at",
        )
        .order("jobber_job_id")
        .range(from, to),
    ),
    fetchAllRows<VisitRow>((from, to) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id, jobber_job_id, start_at, visit_status, completed_at, price_override")
        .order("jobber_visit_id")
        .range(from, to),
    ),
  ]);
  const problem = jobs.error ?? visits.error;
  if (problem) throw new Error(`Couldn't load recurring plans: ${problem.message}`);

  const clientOf = new Map(jobs.data.map((job) => [job.jobber_job_id, job.jobber_client_id]));
  const visitsOf = new Map<string, VisitDay[]>();
  const cleanings = new Map<string, string[]>();
  for (const visit of visits.data) {
    if (!visit.start_at || !visit.jobber_job_id) continue;
    const day = phoenixDay(visit.start_at);
    const done = Boolean(visit.completed_at) || /completed/i.test(visit.visit_status ?? "");
    const override = visit.price_override ?? null;
    const own = visitsOf.get(visit.jobber_job_id) ?? [];
    own.push({ day, done, priceOverride: override === null ? null : toNumber(override) });
    visitsOf.set(visit.jobber_job_id, own);
    const client = clientOf.get(visit.jobber_job_id);
    if (client && done) cleanings.set(client, [...(cleanings.get(client) ?? []), day]);
  }

  const today = phoenixToday();
  let currentMrr = 0;
  let activeRecurringJobs = 0;
  const plans = jobs.data.flatMap((job): Plan[] => {
    if (!job.recurrence_frequency && !/recur/i.test(job.job_type ?? "")) return [];
    const frequency = isFrequency(job.recurrence_frequency) ? job.recurrence_frequency : frequencyFromTitle(job.title);
    if (!frequency) return [];
    const price = toNumber(job.total);
    const open = !isFinished(job.job_status);
    const own = visitsOf.get(job.jobber_job_id) ?? [];
    if (open && job.recurrence_frequency) {
      currentMrr += monthlyValue(price, frequency) + specialPrices({ price, frequency }, own, today) / 12;
      activeRecurringJobs += 1;
    }

    const canceledOn = job.recurrence_cancelled_at ? phoenixDay(job.recurrence_cancelled_at) : null;
    // The old system kept no cancel date, so go by the last cleaning.
    const endedOn = open
      ? null
      : (canceledOn ??
        own
          .filter((visit) => visit.done)
          .map((visit) => visit.day)
          .sort()
          .at(-1) ??
        null);
    // Closed without a visit or a cancellation: never really a plan.
    if (!open && !endedOn) return [];
    const startedOn = planStart(own, job.recurrence_anchor_date?.slice(0, 10) ?? null, endedOn);
    if (!startedOn || !job.jobber_client_id) return [];
    return [{ clientId: job.jobber_client_id, name: job.customer_name ?? "Unnamed Customer", price, frequency, startedOn, endedOn }];
  });

  const moves = movesByMonth(plans, cleanings);
  const monthKeys = lastNMonthKeys(monthsBack);
  const leavers = [...new Set(monthKeys.flatMap((month) => moves.get(month)?.left.map((mover) => mover.clientId) ?? []))];
  const [canceled, logged] = await Promise.all([
    selectByIds<{ jobber_client_id: string; permanently_canceled_reason: string | null }>(
      "customers",
      "jobber_client_id, permanently_canceled_reason",
      "jobber_client_id",
      leavers,
    ),
    selectByIds<{ jobber_client_id: string; reason: string | null }>(
      "customer_intelligence_exclusions",
      "jobber_client_id, reason",
      "jobber_client_id",
      leavers,
      (query) => query.eq("exclusion_type", "deactivation"),
    ),
  ]);
  const reasons = new Map<string, string>();
  for (const row of logged.rows) if (row.reason && row.reason !== "not_a_cancel") reasons.set(row.jobber_client_id, churnReasonLabel(row.reason));
  for (const row of canceled.rows)
    if (row.permanently_canceled_reason) reasons.set(row.jobber_client_id, churnReasonLabel(row.permanently_canceled_reason));

  const sum = (movers: Mover[]) => movers.reduce((total, mover) => total + mover.value, 0);
  const months = monthKeys.map((month): MonthlyRecurringRevenue => {
    const { joined = [], left = [] } = moves.get(month) ?? {};
    const newMrr = sum(joined);
    const lostMrr = sum(left);
    return {
      month,
      newMrr,
      lostMrr,
      netMrr: newMrr - lostMrr,
      joined,
      left: left.map((mover) => ({ ...mover, reason: reasons.get(mover.clientId) ?? null })),
    };
  });

  return { currentMrr, activeRecurringJobs, months };
}
