// Reads the schedule for the 12-month forecast (rules in
// lib/revenueForecastLogic.ts).
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toNumber } from "@/lib/format";
import { isFinished } from "@/lib/jobListLogic";
import { phoenixToday } from "@/lib/phoenixDate";
import { buildRevenueForecast, monthsFrom, type Forecast } from "@/lib/revenueForecastLogic";
import { supabaseServer } from "@/lib/supabase-server";

type JobRow = {
  jobber_client_id: string | null;
  jobber_job_id: string;
  total: number | string | null;
  job_type: string | null;
  job_status: string | null;
  recurrence_frequency: string | null;
};
type VisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  start_at: string;
  visit_status: string | null;
  completed_at: string | null;
  price_override: number | string | null;
};

export async function loadRevenueForecast(): Promise<Forecast> {
  const today = phoenixToday();
  const from = `${monthsFrom(today, -12, 1)[0]}-01T00:00:00-07:00`;
  const until = `${monthsFrom(today, 12, 1)[0]}-01T00:00:00-07:00`;

  const [jobs, visits] = await Promise.all([
    fetchAllRows<JobRow>((a, b) =>
      supabaseServer
        .from("jobber_jobs")
        .select("jobber_job_id, jobber_client_id, total, job_type, job_status, recurrence_frequency")
        .order("jobber_job_id")
        .range(a, b),
    ),
    fetchAllRows<VisitRow>((a, b) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id, jobber_job_id, start_at, visit_status, completed_at, price_override")
        .gte("start_at", from)
        .lt("start_at", until)
        .order("jobber_visit_id")
        .range(a, b),
    ),
  ]);
  const problem = jobs.error ?? visits.error;
  if (problem) throw new Error(`Couldn't load the forecast: ${problem.message}`);

  return buildRevenueForecast(
    today,
    new Map(
      jobs.data.map((job) => [
        job.jobber_job_id,
        {
          clientId: job.jobber_client_id,
          price: toNumber(job.total),
          recurring: Boolean(job.recurrence_frequency) || /recur/i.test(job.job_type ?? ""),
          frequency: job.recurrence_frequency,
          open: !isFinished(job.job_status),
        },
      ]),
    ),
    visits.data.flatMap((visit) =>
      visit.jobber_job_id
        ? {
            jobId: visit.jobber_job_id,
            day: phoenixToday(new Date(visit.start_at)),
            done: Boolean(visit.completed_at) || /completed/i.test(visit.visit_status ?? ""),
            priceOverride: (visit.price_override ?? null) === null ? null : toNumber(visit.price_override),
          }
        : [],
    ),
  );
}
