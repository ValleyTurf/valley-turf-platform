// Who joined and who left each month, for Recurring Revenue. Pure, so it's
// tested; the reading is in lib/recurringRevenue.ts.

export type RecurringJob = {
  jobId: string;
  clientId: string | null;
  name: string;
  title: string | null;
  // Worth per month, whatever the schedule.
  value: number;
  startedOn: string | null;
  canceledOn: string | null;
  active: boolean;
  cancelReason: string | null;
};

export type Mover = { jobId: string; clientId: string | null; name: string; title: string | null; value: number; on: string; note: string | null };
export type MonthMoves = { joined: Mover[]; left: Mover[] };

const DAY = 86_400_000;
// Ending one plan and starting another this close together is a change of
// plan, not a customer lost or won.
const SAME_CHANGE_DAYS = 60;

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

// The schedule's start date is rewritten when a schedule is changed, so a
// visit already done before it means the plan really began back then.
export function realStart(anchorDate: string | null, firstVisitDate: string | null): string | null {
  if (!anchorDate) return null;
  return firstVisitDate && firstVisitDate < anchorDate ? firstVisitDate : anchorDate;
}

export function movesByMonth(jobs: RecurringJob[]): Map<string, MonthMoves> {
  const months = new Map<string, MonthMoves>();
  const add = (kind: keyof MonthMoves, job: RecurringJob, on: string, note: string | null) => {
    const key = on.slice(0, 7);
    if (!months.has(key)) months.set(key, { joined: [], left: [] });
    months.get(key)![kind].push({ jobId: job.jobId, clientId: job.clientId, name: job.name, title: job.title, value: job.value, on, note });
  };
  const others = (job: RecurringJob) => (job.clientId ? jobs.filter((other) => other.clientId === job.clientId && other.jobId !== job.jobId) : []);

  for (const job of jobs) {
    if (job.startedOn) {
      const changed = others(job).some((other) => other.canceledOn && daysApart(other.canceledOn, job.startedOn!) <= SAME_CHANGE_DAYS);
      add("joined", job, job.startedOn, changed ? "Changed plan" : null);
    }
    if (job.canceledOn) {
      const changed = others(job).some((other) => other.startedOn && daysApart(other.startedOn, job.canceledOn!) <= SAME_CHANGE_DAYS);
      const stillHere = others(job).some((other) => other.active);
      add("left", job, job.canceledOn, changed ? "Changed plan" : stillHere ? "Still on another plan" : job.cancelReason);
    }
  }
  for (const month of months.values()) {
    month.joined.sort((a, b) => b.value - a.value);
    month.left.sort((a, b) => b.value - a.value);
  }
  return months;
}
