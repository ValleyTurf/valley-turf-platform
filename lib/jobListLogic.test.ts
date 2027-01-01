import { describe, expect, it } from "vitest";
import { buildJobLines, jobDateRange, jobMatches, jobMoney, sortJobLines, visitTime, type JobRecord, type VisitRecord } from "./jobListLogic";

const today = "2027-01-01";
const job = (id: string, more: Partial<JobRecord> = {}): JobRecord => ({
  jobber_job_id: id,
  jobber_client_id: `c-${id}`,
  customer_name: "Jamie Sample",
  title: "Sample - Quarterly Turf Cleaning",
  job_number: id,
  job_status: "upcoming",
  job_type: "RECURRING",
  recurrence_frequency: "monthly",
  end_at: null,
  updated_at: "2026-12-01T00:00:00Z",
  total: 100,
  ...more,
});
const visit = (jobId: string, day: string, more: Partial<VisitRecord> = {}): VisitRecord => ({
  jobber_visit_id: `${jobId}-${day}`,
  jobber_job_id: jobId,
  title: null,
  visit_status: "UPCOMING",
  start_at: `${day}T16:00:00Z`,
  end_at: `${day}T17:00:00Z`,
  completed_at: null,
  ...more,
});
const build = (jobs: JobRecord[], visits: VisitRecord[], more: Partial<Parameters<typeof buildJobLines>[0]> = {}) =>
  buildJobLines({
    jobs,
    visits,
    scheduled: new Set(visits.map((v) => v.jobber_job_id!)),
    gaps: new Map(),
    range: jobDateRange("next-30-days", today),
    everyJob: false,
    today,
    ...more,
  });

describe("buildJobLines", () => {
  it("lists jobs with a visit in the dates, and a new job with none at all", () => {
    const lines = build([job("1"), job("2"), job("3")], [visit("1", "2027-01-10"), visit("2", "2027-05-10")]);
    expect(lines.map((line) => [line.id, line.state])).toEqual([
      ["1", "upcoming"],
      ["3", "unscheduled"],
    ]);
  });

  it("doesn't call a finished or cancelled job not scheduled", () => {
    expect(build([job("1", { job_status: "archived" }), job("2", { job_status: "completed" })], [])).toEqual([]);
  });

  it("says when a past visit was never marked done", () => {
    const range = jobDateRange("last-30-days", today);
    const lines = build([job("1"), job("2")], [visit("1", "2026-12-27"), visit("2", "2026-12-27", { completed_at: "2026-12-27T20:00:00Z" })], {
      range,
    });
    expect(lines.map((line) => line.state)).toEqual(["late", "completed"]);
  });

  it("counts a one-time job that closed itself as completed", () => {
    const done = job("1", { job_status: "archived", job_type: "ONE_OFF", recurrence_frequency: null });
    const visits = [visit("1", "2026-12-27", { completed_at: "2026-12-27T20:00:00Z" })];
    expect(build([done], visits, { range: jobDateRange("last-30-days", today) })[0]).toMatchObject({ state: "completed", archived: true });
    expect(build([done], visits, { range: jobDateRange("all", today), everyJob: true })[0].state).toBe("archived");
  });

  it("names how often, and drops the customer's name from the work", () => {
    const [line, once] = build([job("1", { recurrence_frequency: "biweekly" }), job("2", { job_type: "ONE_OFF", recurrence_frequency: null })], []);
    expect(line).toMatchObject({ kind: "Other", howOften: "Every 2 weeks", work: "Quarterly Turf Cleaning" });
    expect(once.kind).toBe("One-Time");
  });
});

describe("money, sorting and searching", () => {
  it("counts a job's price once a month, not once a visit", () => {
    const [line] = build([job("1")], [visit("1", "2027-01-05"), visit("1", "2027-01-19")]);
    expect(jobMoney(line)).toBe(100);
    const [two] = build([job("1")], [visit("1", "2027-01-05"), visit("1", "2027-02-05")], {
      range: { startDate: "2027-01-01", endDate: "2027-02-28" },
    });
    expect(jobMoney(two)).toBe(200);
  });

  it("puts new jobs first, then gaps, then the soonest", () => {
    const gaps = new Map([["2", { key: "k", text: "t", label: "l" }]]);
    const lines = build([job("1"), job("2"), job("3"), job("4")], [visit("1", "2027-01-20"), visit("2", "2027-01-25"), visit("4", "2027-01-05")], {
      gaps,
    });
    expect(sortJobLines(lines, null, "asc", today, false).map((line) => line.id)).toEqual(["3", "2", "4", "1"]);
  });

  it("finds by customer, work or job number", () => {
    const [line] = build([job("N-38")], []);
    expect(jobMatches(line, "job #n-38")).toBe(true);
    expect(jobMatches(line, "jamie")).toBe(true);
    expect(jobMatches(line, "quarterly")).toBe(true);
    expect(jobMatches(line, "casey")).toBe(false);
  });
});

describe("dates", () => {
  it("handles months across a year end", () => {
    expect(jobDateRange("last-month", today)).toEqual({ startDate: "2026-12-01", endDate: "2026-12-31" });
    expect(jobDateRange("2-months-out", "2026-12-31")).toEqual({ startDate: "2027-02-01", endDate: "2027-02-28" });
    expect(jobDateRange("next-7-days", "2026-12-31")).toEqual({ startDate: "2026-12-31", endDate: "2027-01-06" });
    expect(jobDateRange("custom", today, "2027-03-01", "2027-02-01")).toEqual({ startDate: "2027-02-01", endDate: "2027-03-01" });
  });

  it("shows a time, or none for an any-time visit", () => {
    expect(visitTime({ startAt: "2027-01-05T17:15:00Z", endAt: "2027-01-05T18:00:00Z" })).toBe("10:15 AM to 11:00 AM");
    expect(visitTime({ startAt: "2027-01-05T07:00:00Z", endAt: "2027-01-06T06:59:00Z" })).toBeNull();
  });
});
