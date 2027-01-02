// Reads the schedule for the 12-month forecast (rules in
// lib/revenueForecastLogic.ts).
import "server-only";
import { toNumber } from "@/lib/format";
import { isFinished } from "@/lib/jobListLogic";
import { phoenixToday } from "@/lib/phoenixDate";
import { buildRevenueForecast, monthsFrom, type Forecast } from "@/lib/revenueForecastLogic";
import { allJobs, allVisits } from "@/lib/wholeTables";

export async function loadRevenueForecast(): Promise<Forecast> {
  const today = phoenixToday();
  const from = `${monthsFrom(today, -12, 1)[0]}-01T00:00:00-07:00`;
  const until = `${monthsFrom(today, 12, 1)[0]}-01T00:00:00-07:00`;

  const [jobs, visits] = await Promise.all([allJobs(), allVisits({ from, until })]);

  return buildRevenueForecast(
    today,
    new Map(
      jobs.map((job) => [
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
    visits.flatMap((visit) =>
      visit.jobber_job_id && visit.start_at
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
