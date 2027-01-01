// What the Jobs page's address asks for, shared with its CSV download so the
// file always has the same jobs as the screen.
import "server-only";
import { loadJobList } from "@/lib/jobList";
import { JOB_DATES, JOB_KINDS, jobMatches, sortJobLines, type JobDates, type JobSort, type JobState } from "@/lib/jobListLogic";
import { phoenixToday } from "@/lib/phoenixDate";

export type JobParams = {
  q?: string;
  kind?: string;
  timeframe?: string;
  start?: string;
  end?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

export const JOB_STATUSES: { value: string; label: string; states: JobState[] | null }[] = [
  { value: "all", label: "Any", states: null },
  { value: "unscheduled", label: "Not Scheduled", states: ["unscheduled"] },
  { value: "gap", label: "Schedule Gap", states: ["gap"] },
  { value: "upcoming", label: "Upcoming", states: ["upcoming"] },
  { value: "completed", label: "Completed", states: ["completed"] },
  { value: "late", label: "Not Marked Done", states: ["late"] },
  { value: "archived", label: "Archived", states: ["archived"] },
];

export async function loadJobView(params: JobParams) {
  const today = phoenixToday();
  const search = String(params.q ?? "").trim();
  const status = JOB_STATUSES.find((option) => option.value === params.status) ?? JOB_STATUSES[0];
  const asked = JOB_DATES.find((option) => option.value === params.timeframe)?.value;
  // A search, or looking for archived jobs, goes through everything unless
  // dates were picked too.
  const dates: JobDates = asked ?? (search || status.value === "archived" ? "all" : "next-30-days");
  const kind = JOB_KINDS.find((option) => option === params.kind) ?? null;
  const sort = (["name", "date", "price"] as JobSort[]).find((option) => option === params.sort) ?? null;
  const dir: "asc" | "desc" = params.dir === "desc" ? "desc" : "asc";

  const { lines: all, startDate, endDate } = await loadJobList({ dates, start: params.start, end: params.end, today });
  const shown = all.filter(
    (line) =>
      (!kind || line.kind === kind) &&
      jobMatches(line, search) &&
      (status.value === "archived"
        ? line.archived
        : status.states
          ? status.states.includes(line.state)
          : !line.archived || Boolean(search) || dates !== "all"),
  );
  const lines = sortJobLines(shown, sort, dir, today, endDate <= today && dates !== "today");

  return { lines, today, search, status: status.value, dates, datesPicked: Boolean(asked), kind, sort, dir, startDate, endDate };
}
