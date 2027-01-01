// Reads the Jobs page's list (lib/jobListLogic.ts builds the lines).
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { buildJobLines, isFinished, jobDateRange, type JobDates, type JobLine, type JobRecord, type VisitRecord } from "@/lib/jobListLogic";
import { describeGap, findRecurringScheduleGaps } from "@/lib/recurringGaps";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

const PHOENIX = "-07:00";

export async function loadJobList(params: { dates: JobDates; start?: string; end?: string; today: string }): Promise<{
  lines: JobLine[];
  startDate: string;
  endDate: string;
}> {
  const range = jobDateRange(params.dates, params.today, params.start, params.end);
  // Visits are read wider than the dates asked for, to tell a job that's
  // never been scheduled from one that just isn't due.
  const wide = jobDateRange("all", params.today);
  const from = range.startDate < wide.startDate ? range.startDate : wide.startDate;
  const to = range.endDate > wide.endDate ? range.endDate : wide.endDate;

  const [jobs, visits, gaps] = await Promise.all([
    fetchAllRows<JobRecord>((a, b) =>
      supabaseServer
        .from("jobber_jobs")
        .select(
          "jobber_job_id, jobber_client_id, customer_name, title, job_number, job_status, job_type, recurrence_frequency, end_at, updated_at, total",
        )
        .order("jobber_job_id")
        .range(a, b),
    ),
    fetchAllRows<VisitRecord>((a, b) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id, jobber_job_id, title, visit_status, start_at, end_at, completed_at")
        // The Schedule's own rule: a cancelled job's visits are left out
        // unless they were already done.
        .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
        .gte("start_at", `${from}T00:00:00${PHOENIX}`)
        .lte("start_at", `${to}T23:59:59${PHOENIX}`)
        .order("jobber_visit_id")
        .range(a, b),
    ),
    // A failed check hides the marks rather than taking the page down.
    findRecurringScheduleGaps().catch((error) => {
      console.error("Schedule gap check failed:", error);
      return { gaps: [], errors: [] };
    }),
  ]);
  const problem = jobs.error ?? visits.error;
  if (problem) throw new Error(problem.message);

  const scheduled = new Set(visits.data.flatMap((visit) => visit.jobber_job_id ?? []));
  const unseen = jobs.data.filter((job) => !isFinished(job.job_status) && !scheduled.has(job.jobber_job_id)).map((job) => job.jobber_job_id);
  const older = await selectByIds<{ jobber_job_id: string }>("jobber_visits", "jobber_visit_id, jobber_job_id", "jobber_job_id", unseen, (query) =>
    query.not("start_at", "is", null),
  );
  if (older.error) throw new Error(older.error);
  for (const visit of older.rows) scheduled.add(visit.jobber_job_id);

  return {
    lines: buildJobLines({
      jobs: jobs.data,
      visits: visits.data,
      scheduled,
      gaps: new Map(
        gaps.gaps.map((gap) => [
          gap.jobId,
          {
            key: gap.key,
            label: describeGap(gap),
            text:
              gap.kind === "gap"
                ? `Nothing between ${gap.from} and ${gap.to} (${gap.days} days)`
                : gap.from
                  ? `Nothing scheduled after ${gap.from}`
                  : "Nothing scheduled",
          },
        ]),
      ),
      range,
      everyJob: params.dates === "all",
      today: params.today,
    }),
    ...range,
  };
}

export async function loadContacts(clientIds: string[]): Promise<Map<string, { email: string | null; phone: string | null }>> {
  const { rows } = await selectByIds<{ jobber_client_id: string; email: string | null; phone: string | null }>(
    "customers",
    "jobber_client_id, email, phone",
    "jobber_client_id",
    clientIds,
  );
  return new Map(rows.map((row) => [row.jobber_client_id, row]));
}
