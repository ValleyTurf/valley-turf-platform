import { describe, expect, it } from "vitest";
import { buildRevenueForecast, withoutInvoiced, monthsFrom, type ForecastJob, type ForecastVisit } from "@/lib/revenueForecastLogic";

const TODAY = "2027-01-05";
const job = (changes: Partial<ForecastJob>): ForecastJob => ({ price: 100, recurring: true, frequency: "monthly", open: true, ...changes });
const visit = (jobId: string, day: string, changes: Partial<ForecastVisit> = {}): ForecastVisit => ({
  jobId,
  day,
  done: day < TODAY,
  priceOverride: null,
  ...changes,
});
const build = (jobs: Record<string, ForecastJob>, visits: ForecastVisit[]) => buildRevenueForecast(TODAY, new Map(Object.entries(jobs)), visits);

describe("buildRevenueForecast", () => {
  it("covers this month and the next 11", () => {
    const { months } = build({}, []);
    expect([months.length, months[0].month, months[11].month]).toEqual([12, "2027-01", "2027-12"]);
    expect(monthsFrom("2026-12-31", -12, 1)).toEqual(["2025-12"]);
  });
  it("counts a weekly plan once a month, and the rest by the visit", () => {
    const { months } = build({ w: job({ price: 500, frequency: "weekly" }), q: job({ price: 245, frequency: "quarterly" }) }, [
      visit("w", "2027-02-01"),
      visit("w", "2027-02-08"),
      visit("w", "2027-03-01"),
      visit("q", "2027-02-21"),
    ]);
    expect(months.slice(1, 3).map((month) => month.recurring)).toEqual([745, 500]);
  });
  it("uses a visit's own price, and skips a closed job's leftover visits", () => {
    const { months } = build({ a: job({}), b: job({ open: false }) }, [
      visit("a", "2027-02-01", { priceOverride: 60 }),
      visit("b", "2027-02-01"),
      visit("b", "2027-01-02"),
    ]);
    expect(months.slice(0, 2).map((month) => month.recurring)).toEqual([100, 60]);
  });
  it("goes by last year for one-off work, unless more is booked", () => {
    const one = { recurring: false, frequency: null };
    const { months } = build({ a: job({ ...one, price: 300, open: false }), b: job({ ...one, price: 700 }), c: job({ ...one, price: 50 }) }, [
      visit("a", "2026-02-10"),
      visit("a", "2026-02-11"),
      visit("b", "2027-03-02"),
      visit("c", "2027-02-02"),
    ]);
    expect(months.slice(1, 3).map((month) => month.oneOff)).toEqual([300, 700]);
  });
  it("lists only the recurring work still to do, by day", () => {
    const { recurringDays } = build({ a: job({}), w: job({ price: 500, frequency: "weekly" }), o: job({ recurring: false }) }, [
      visit("a", "2027-01-02"),
      visit("a", "2027-02-02"),
      visit("w", "2027-01-02"),
      visit("w", "2027-01-09"),
      visit("o", "2027-01-20"),
    ]);
    expect(recurringDays).toEqual([{ day: "2027-02-02", amount: 100 }]);
  });
});

describe("withoutInvoiced", () => {
  const days = [
    { day: "2027-01-08", amount: 500, flatFor: "a" },
    { day: "2027-02-05", amount: 500, flatFor: "a" },
    { day: "2027-01-09", amount: 500 },
  ];
  it("drops only the month that's already billed", () => {
    expect(withoutInvoiced(days, "2027-01", [{ clientId: "a", total: 500 }])).toEqual(days.slice(1));
    expect(withoutInvoiced(days, "2027-01", [{ clientId: "a", total: 90 }, { clientId: "b", total: 500 }])).toEqual(days);
  });
});
