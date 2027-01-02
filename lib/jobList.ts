// Reads the Jobs page's list (lib/jobListLogic.ts builds the lines).
import "server-only";
import { buildJobLines, jobDateRange, type JobDates, type JobLine, type VisitRecord } from "@/lib/jobListLogic";
import { describeGap, findRecurringScheduleGaps } from "@/lib/recurringGaps";
import { selectByIds } from "@/lib/selectByIds";
import { allJobs, allVisits, type VisitRow } from "@/lib/wholeTables";

const PHOENIX = "-07:00";

export async function loadJobList(params: { dates: JobDates; start?: string; end?: string; today: string }): Promise<{
  lines: JobLine[];
  startDate: string;
  endDate: string;
}> {
  const range = jobDateRange(params.dates, params.today, params.start, params.end);

  const [jobs, visits] = await Promise.all([allJobs(), allVisits()]);
  // A failed check hides the marks rather than taking the page down.
  const gaps: Awaited<ReturnType<typeof findRecurringScheduleGaps>> = await findRecurringScheduleGaps({ jobs, visits }).catch((error) => {
    console.error("Schedule gap check failed:", error);
    return { gaps: [], errors: [] };
  });

  const [from, until] = [Date.parse(`${range.startDate}T00:00:00${PHOENIX}`), Date.parse(`${range.endDate}T23:59:59${PHOENIX}`)];
  const inRange = visits.filter((visit): visit is VisitRow & VisitRecord => {
    // The Schedule's own rule: a cancelled job's visits are left out
    // unless they were already done.
    if (!visit.start_at || (visit.job_status === "archived" && !visit.completed_at)) return false;
    const when = Date.parse(visit.start_at);
    return when >= from && when <= until;
  });

  return {
    lines: buildJobLines({
      jobs,
      visits: inRange,
      // Telling a job that's never been scheduled from one that just isn't due.
      scheduled: new Set(visits.flatMap((visit) => (visit.start_at && visit.jobber_job_id) || [])),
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
