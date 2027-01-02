// One list of jobs with their visits, for the Jobs page (Ryan, 2027-01-01):
// it used to be Jobs, Recurring Services and the Visits report. Pure, so it
// can be tested; lib/jobList.ts does the reading.
import { PLAN_NAMES } from "@/lib/planNames";
import { workOn } from "@/lib/moneyListLogic";

export type JobRecord = {
  jobber_job_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  title: string | null;
  job_number: string | null;
  job_status: string | null;
  job_type: string | null;
  recurrence_frequency: string | null;
  end_at: string | null;
  updated_at: string | null;
  total: number | string | null;
};

export type VisitRecord = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string;
  end_at: string | null;
  completed_at: string | null;
};

export const JOB_KINDS = ["Monthly", "Bimonthly", "Quarterly", "Triannual", "Semi-Annual", "Other", "One-Time"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

const HOW_OFTEN: Record<string, [JobKind, string]> = {
  weekly: ["Other", PLAN_NAMES.weekly],
  biweekly: ["Other", PLAN_NAMES.biweekly],
  monthly: ["Monthly", PLAN_NAMES.monthly],
  bimonthly: ["Bimonthly", PLAN_NAMES.bimonthly],
  quarterly: ["Quarterly", PLAN_NAMES.quarterly],
  triannual: ["Triannual", PLAN_NAMES.triannual],
  semiannual: ["Semi-Annual", PLAN_NAMES.semiannual],
  annual: ["Other", PLAN_NAMES.annual],
};

export type JobVisit = {
  id: string;
  day: string;
  startAt: string;
  endAt: string | null;
  title: string | null;
  state: "completed" | "late" | "upcoming";
};

// unscheduled: a job nobody has put on the schedule yet.
// gap: a recurring job with a hole in its schedule (lib/recurringGaps.ts).
export type JobState = "unscheduled" | "gap" | "late" | "upcoming" | "completed" | "archived";

export type JobLine = {
  id: string;
  clientId: string | null;
  name: string;
  number: string | null;
  work: string;
  kind: JobKind;
  howOften: string;
  price: number | null;
  runsUntil: string | null;
  updatedAt: string;
  state: JobState;
  // Closed out or cancelled. A one-time job closes itself once it's done, so
  // in a set of dates it still counts as completed.
  archived: boolean;
  gap: { key: string; text: string; label: string } | null;
  // In the dates shown, earliest first.
  visits: JobVisit[];
};

export const isArchived = (status: string | null) => /archived|cancel/i.test(status ?? "");
export const isFinished = (status: string | null) => isArchived(status) || /completed/i.test(status ?? "");

const phoenixDay = (timestamp: string) => new Date(Date.parse(timestamp) - 7 * 3_600_000).toISOString().slice(0, 10);

export function buildJobLines(input: {
  jobs: JobRecord[];
  visits: VisitRecord[];
  // Jobs that have a visit at any time, in these dates or not.
  scheduled: Set<string>;
  gaps: Map<string, { key: string; text: string; label: string }>;
  range: { startDate: string; endDate: string };
  // List every job, not just ones with a visit in the dates.
  everyJob: boolean;
  today: string;
}): JobLine[] {
  const byJob = new Map<string, JobVisit[]>();
  for (const visit of input.visits) {
    if (!visit.jobber_job_id) continue;
    const day = phoenixDay(visit.start_at);
    if (day < input.range.startDate || day > input.range.endDate) continue;
    const done = Boolean(visit.completed_at) || /completed/i.test(visit.visit_status ?? "");
    const list = byJob.get(visit.jobber_job_id) ?? [];
    list.push({
      id: visit.jobber_visit_id,
      day,
      startAt: visit.start_at,
      endAt: visit.end_at,
      title: visit.title,
      state: done ? "completed" : day < input.today ? "late" : "upcoming",
    });
    byJob.set(visit.jobber_job_id, list);
  }

  return input.jobs.flatMap((job): JobLine[] => {
    const id = job.jobber_job_id;
    const visits = (byJob.get(id) ?? []).sort((a, b) => a.startAt.localeCompare(b.startAt));
    const active = !isFinished(job.job_status);
    const unscheduled = active && !input.scheduled.has(id);
    const gap = active ? (input.gaps.get(id) ?? null) : null;
    if (!visits.length && !unscheduled && !gap && !input.everyJob) return [];

    const recurring = /recur/i.test(job.job_type ?? "") || Boolean(job.recurrence_frequency);
    const [kind, howOften] = recurring
      ? (HOW_OFTEN[job.recurrence_frequency ?? ""] ?? ["Other", "Recurring"])
      : (["One-Time", "One time"] as [JobKind, string]);
    const name = job.customer_name || "Unnamed customer";
    const state: JobState = unscheduled
      ? "unscheduled"
      : gap
        ? "gap"
        : isArchived(job.job_status) && (input.everyJob || !visits.length)
          ? "archived"
          : visits.some((visit) => visit.state === "late") && !input.everyJob
            ? "late"
            : visits.some((visit) => visit.state === "upcoming")
              ? "upcoming"
              : "completed";

    return [
      {
        id,
        clientId: job.jobber_client_id,
        name,
        number: job.job_number,
        work: withoutLastName(workOn(job.title, name), name).replace(new RegExp(`, ${howOften}$`, "i"), ""),
        kind,
        howOften,
        price: job.total === null ? null : Number(job.total),
        runsUntil: job.end_at ? phoenixDay(job.end_at) : null,
        updatedAt: job.updated_at ?? "",
        state,
        archived: isArchived(job.job_status),
        gap,
        visits,
      },
    ];
  });
}

// Older titles start with just the last name: "Cobb - Quarterly Turf Cleaning".
function withoutLastName(work: string, name: string): string {
  const last = name.trim().split(/\s+/).at(-1) ?? "";
  return last && work.toLowerCase().startsWith(`${last.toLowerCase()}, `) ? work.slice(last.length + 2) : work;
}

// A job's price is for the month, however many visits it has in it (the same
// rule as the Schedule), so it counts once for each month it has a visit.
export function jobMoney(line: JobLine): number {
  return (line.price ?? 0) * new Set(line.visits.map((visit) => visit.day.slice(0, 7))).size;
}

export type JobSort = "name" | "date" | "price";

// Left alone: new jobs with no date, then schedule gaps, then by date, soonest
// first when looking ahead and latest first when looking back.
export function sortJobLines(lines: JobLine[], sort: JobSort | null, direction: "asc" | "desc", today: string, lookingBack: boolean): JobLine[] {
  const next = (line: JobLine) => line.visits.find((visit) => visit.day >= today)?.day ?? null;
  const last = (line: JobLine) => line.visits.filter((visit) => visit.day <= today).at(-1)?.day ?? "";
  const byDate = (a: JobLine, b: JobLine) => {
    if (lookingBack) return last(b).localeCompare(last(a));
    return (next(a) ?? "9999").localeCompare(next(b) ?? "9999") || last(b).localeCompare(last(a));
  };
  const rank = (line: JobLine) => (line.state === "unscheduled" ? 0 : line.state === "gap" ? 1 : 2);

  if (!sort) {
    return [...lines].sort(
      (a, b) => rank(a) - rank(b) || (rank(a) === 0 ? b.updatedAt.localeCompare(a.updatedAt) : byDate(a, b)) || a.name.localeCompare(b.name),
    );
  }
  const compare = {
    name: (a: JobLine, b: JobLine) => a.name.localeCompare(b.name),
    date: byDate,
    price: (a: JobLine, b: JobLine) => (a.price ?? 0) - (b.price ?? 0),
  }[sort];
  return [...lines].sort((a, b) => (direction === "asc" ? compare(a, b) : compare(b, a)) || a.name.localeCompare(b.name));
}

export function jobMatches(line: JobLine, search: string): boolean {
  const query = search
    .trim()
    .toLowerCase()
    .replace(/^#|^job\s*#?\s*(?=\S*\d)/, "");
  return !query || [line.name, line.number ?? "", line.work].some((text) => text.toLowerCase().includes(query));
}

export const JOB_DATES = [
  { value: "today", label: "Today" },
  { value: "next-7-days", label: "Next 7 Days" },
  { value: "next-30-days", label: "Next 30 Days" },
  { value: "this-month", label: "This Month" },
  { value: "next-month", label: "Next Month" },
  { value: "2-months-out", label: "2 Months Out" },
  { value: "3-months-out", label: "3 Months Out" },
  { value: "last-7-days", label: "Last 7 Days" },
  { value: "last-30-days", label: "Last 30 Days" },
  { value: "last-month", label: "Last Month" },
  { value: "ytd", label: "This Year So Far" },
  { value: "all", label: "All Jobs" },
  { value: "custom", label: "Custom" },
] as const;

export type JobDates = (typeof JOB_DATES)[number]["value"];

// How far each way "All Jobs" looks for visits: a year and a bit, so a
// once-a-year job still has one on each side.
const ALL_DAYS = 400;

export function jobDateRange(dates: JobDates, today: string, start?: string, end?: string): { startDate: string; endDate: string } {
  const [year, month, day] = today.split("-").map(Number);
  const key = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const range = (startDate: string, endDate: string) => ({ startDate, endDate });
  const wholeMonth = (away: number) => range(key(year, month + away, 1), key(year, month + away + 1, 0));

  switch (dates) {
    case "today":
      return range(today, today);
    case "next-7-days":
      return range(today, key(year, month, day + 6));
    case "next-30-days":
      return range(today, key(year, month, day + 29));
    case "this-month":
      return wholeMonth(0);
    case "next-month":
      return wholeMonth(1);
    case "2-months-out":
      return wholeMonth(2);
    case "3-months-out":
      return wholeMonth(3);
    case "last-7-days":
      return range(key(year, month, day - 6), today);
    case "last-30-days":
      return range(key(year, month, day - 29), today);
    case "last-month":
      return wholeMonth(-1);
    case "ytd":
      return range(key(year, 1, 1), today);
    case "all":
      return range(key(year, month, day - ALL_DAYS), key(year, month, day + ALL_DAYS));
    case "custom": {
      const valid = (value?: string) => (value && !Number.isNaN(Date.parse(value)) ? value.slice(0, 10) : null);
      const from = valid(start) ?? today;
      const to = valid(end) ?? key(year, month, day + 29);
      return from <= to ? range(from, to) : range(to, from);
    }
  }
}

// "10:15 AM", or null for a visit with no time set (stored as all day).
export function visitTime(visit: { startAt: string; endAt: string | null }): string | null {
  const clock = (value: string) => new Date(value).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
  const start = clock(visit.startAt);
  if (start === "12:00 AM") return null;
  return visit.endAt ? `${start} to ${clock(visit.endAt)}` : start;
}
