// Everyone's plans, last visit and next visit, straight from jobs and visits.
// The recurring_customers view it replaced (2027-01-02) missed six people on
// plans, Lehi Cove among them.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { isFinished } from "@/lib/jobListLogic";
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { PLANS } from "@/lib/planNames";
import { frequencyFromTitle, isFrequency } from "@/lib/recurringRevenueLogic";
import { supabaseServer } from "@/lib/supabase-server";

type JobRow = {
  jobber_job_id: string;
  jobber_client_id: string | null;
  title: string | null;
  total: number | string | null;
  job_type: string | null;
  job_status: string | null;
  recurrence_frequency: string | null;
  recurrence_cancelled_at: string | null;
};

async function loadJobs(): Promise<JobRow[]> {
  const { data, error } = await fetchAllRows<JobRow>((from, to) =>
    supabaseServer
      .from("jobber_jobs")
      .select("jobber_job_id, jobber_client_id, title, total, job_type, job_status, recurrence_frequency, recurrence_cancelled_at")
      .order("jobber_job_id")
      .range(from, to),
  );
  if (error) throw new Error(`Couldn't load plans: ${error.message}`);
  return data;
}

// Two jobs on the same plan are one price.
export type PlanPrice = { plan: RecurrenceFrequency; price: number };

function plansFrom(jobs: JobRow[]): Map<string, PlanPrice[]> {
  const plans = new Map<string, PlanPrice[]>();
  for (const job of jobs) {
    if (!job.jobber_client_id || isFinished(job.job_status) || job.recurrence_cancelled_at) continue;
    if (!job.recurrence_frequency && !/recur/i.test(job.job_type ?? "")) continue;
    const plan = isFrequency(job.recurrence_frequency) ? job.recurrence_frequency : (frequencyFromTitle(job.title) ?? "monthly");
    const list = plans.get(job.jobber_client_id) ?? [];
    const same = list.find((mine) => mine.plan === plan);
    if (same) same.price += Number(job.total ?? 0);
    else list.push({ plan, price: Number(job.total ?? 0) });
    plans.set(job.jobber_client_id, list);
  }
  for (const list of plans.values()) list.sort((a, b) => PLANS.indexOf(a.plan) - PLANS.indexOf(b.plan));
  return plans;
}

// Who is on a plan right now, and which.
export const loadActivePlans = async (): Promise<Map<string, RecurrenceFrequency[]>> =>
  new Map(Array.from(plansFrom(await loadJobs()), ([id, plans]) => [id, plans.map(({ plan }) => plan)]));

export type CustomerActivity = { plans: RecurrenceFrequency[]; prices: PlanPrice[]; lastVisit: string | null; nextVisit: string | null };

export async function loadCustomerActivity(): Promise<Map<string, CustomerActivity>> {
  const today = phoenixToday();
  const [jobs, visits] = await Promise.all([
    loadJobs(),
    fetchAllRows<{
      jobber_client_id: string | null;
      jobber_job_id: string | null;
      start_at: string | null;
      completed_at: string | null;
      visit_status: string | null;
    }>((from, to) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_client_id, jobber_job_id, start_at, completed_at, visit_status")
        .order("jobber_visit_id")
        .range(from, to),
    ),
  ]);
  if (visits.error) throw new Error(`Couldn't load visits: ${visits.error.message}`);

  // A closed job's leftover visits won't happen.
  const closed = new Set(jobs.filter((job) => isFinished(job.job_status)).map((job) => job.jobber_job_id));
  const people = new Map<string, CustomerActivity>();
  const person = (id: string) => {
    const found = people.get(id) ?? { plans: [], prices: [], lastVisit: null, nextVisit: null };
    people.set(id, found);
    return found;
  };
  for (const [id, prices] of plansFrom(jobs)) Object.assign(person(id), { prices, plans: prices.map(({ plan }) => plan) });
  for (const visit of visits.data) {
    if (!visit.jobber_client_id) continue;
    const when = visit.start_at ?? visit.completed_at;
    if (!when) continue;
    const day = phoenixDayOf(when);
    const who = person(visit.jobber_client_id);
    if (visit.completed_at || /completed/i.test(visit.visit_status ?? "")) {
      if (!who.lastVisit || day > who.lastVisit) who.lastVisit = day;
    } else if (day >= today && !closed.has(visit.jobber_job_id ?? "")) {
      if (!who.nextVisit || day < who.nextVisit) who.nextVisit = day;
    }
  }
  return people;
}
