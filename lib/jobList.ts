// Reads the Jobs page's list (lib/jobListLogic.ts builds the lines).
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { buildJobLines, isFinished, jobDateRange, type JobDates, type JobLine, type JobRecord, type VisitRecord } from "@/lib/jobListLogic";
import { describeGap, findRecurringScheduleGaps } from "@/lib/recurringGaps";
import { selectByIds } from "@/lib/selectByIds";
import { startEarly } from "@/lib/startEarly";
import { supabaseServer } from "@/lib/supabase-server";

const PHOENIX = "-07:00";

export async function loadJobList(params: { dates: JobDates; start?: string; end?: string; today: string }): Promise<{
  lines: JobLine[];
  startDate: string;
  endDate: string;
}> {
  const range = jobDateRange(params.dates, params.today, params.start, params.end);

  const jobsEarly = startEarly(
    fetchAllRows<JobRecord>((a, b) =>
      supabaseServer
        .from("jobber_jobs")
        .select(
          "jobber_job_id, jobber_client_id, customer_name, title, job_number, job_status, job_type, recurrence_frequency, end_at, updated_at, total",
        )
        .order("jobber_job_id")
        .range(a, b),
    ),
  );
  const visitsEarly = startEarly(
    fetchAllRows<VisitRecord>((a, b) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id, jobber_job_id, title, visit_status, start_at, end_at, completed_at")
        // The Schedule's own rule: a cancelled job's visits are left out
        // unless they were already done.
        .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
        .gte("start_at", `${range.startDate}T00:00:00${PHOENIX}`)
        .lte("start_at", `${range.endDate}T23:59:59${PHOENIX}`)
        .order("jobber_visit_id")
        .range(a, b),
    ),
  );
  // A failed check hides the marks rather than taking the page down.
  const gapsEarly: ReturnType<typeof findRecurringScheduleGaps> = findRecurringScheduleGaps().catch((error) => {
    console.error("Schedule gap check failed:", error);
    return { gaps: [], errors: [] };
  });

  const [jobs, visits] = await Promise.all([jobsEarly, visitsEarly]);
  const problem = jobs.error ?? visits.error;
  if (problem) throw new Error(problem.message);

  // Telling a job that's never been scheduled from one that just isn't due:
  // the gap check has already looked at every recurring job, so only ask
  // about the others.
  const scheduled = new Set(visits.data.flatMap((visit) => visit.jobber_job_id ?? []));
  const open = jobs.data.filter((job) => !isFinished(job.job_status));
  const hasVisits = (ids: string[]) =>
    selectByIds<{ jobber_job_id: string }>("jobber_visits", "jobber_visit_id, jobber_job_id", "jobber_job_id", ids, (query) =>
      query.not("start_at", "is", null),
    );
  const unseen = (list: JobRecord[]) => list.map((job) => job.jobber_job_id).filter((id) => !scheduled.has(id));
  const [oneTime, gaps] = await Promise.all([hasVisits(unseen(open.filter((job) => !job.recurrence_frequency))), gapsEarly]);
  for (const id of gaps.scheduled ?? []) scheduled.add(id);
  const older = await hasVisits(unseen(open.filter((job) => job.recurrence_frequency)));
  if (oneTime.error || older.error) throw new Error(oneTime.error ?? older.error ?? "");
  for (const visit of [...oneTime.rows, ...older.rows]) scheduled.add(visit.jobber_job_id);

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
