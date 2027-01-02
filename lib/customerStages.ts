// Everyone's plans, last visit and next visit, straight from jobs and visits.
// The recurring_customers view it replaced (2027-01-02) missed six people on
// plans, Lehi Cove among them.
import "server-only";
import { isFinished } from "@/lib/jobListLogic";
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { PLANS } from "@/lib/planNames";
import { frequencyFromTitle, isFrequency } from "@/lib/recurringRevenueLogic";
import { allJobs, allVisits, type JobRow } from "@/lib/wholeTables";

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
  new Map(Array.from(plansFrom(await allJobs()), ([id, plans]) => [id, plans.map(({ plan }) => plan)]));

export type CustomerActivity = { plans: RecurrenceFrequency[]; prices: PlanPrice[]; lastVisit: string | null; nextVisit: string | null };

export async function loadCustomerActivity(): Promise<Map<string, CustomerActivity>> {
  const today = phoenixToday();
  const [jobs, visits] = await Promise.all([allJobs(), allVisits()]);

  // A closed job's leftover visits won't happen.
  const closed = new Set(jobs.filter((job) => isFinished(job.job_status)).map((job) => job.jobber_job_id));
  const people = new Map<string, CustomerActivity>();
  const person = (id: string) => {
    const found = people.get(id) ?? { plans: [], prices: [], lastVisit: null, nextVisit: null };
    people.set(id, found);
    return found;
  };
  for (const [id, prices] of plansFrom(jobs)) Object.assign(person(id), { prices, plans: prices.map(({ plan }) => plan) });
  for (const visit of visits) {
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
