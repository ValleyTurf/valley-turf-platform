import { describe, expect, it } from "vitest";
import { laborRowOn, materialsForVisit, rateOn, startDayProblem } from "./laborRateHistory";

const old = { id: "old", name: "Labor - Casey Sample", start_date: "2026-01-01", end_date: "2026-12-19" };
const now = { id: "now", name: "Labor - Casey Sample", start_date: "2026-12-20", end_date: null };
const other = { id: "other", name: "Labor - Drew Tester", start_date: "2026-08-16", end_date: null };
const fuel = { id: "fuel", name: "Fuel", start_date: null, end_date: null };
const all = [fuel, old, now, other];

describe("rateOn", () => {
  const past = [{ rate: 15.5, end_date: "2026-12-19" }, { rate: 14, end_date: "2026-06-30" }];
  it("uses the rate from that day", () => {
    expect(rateOn(17.5, past, "2026-06-30")).toBe(14);
    expect(rateOn(17.5, past, "2026-12-19")).toBe(15.5);
    expect(rateOn(17.5, past, "2026-12-20")).toBe(17.5);
    expect(rateOn(17.5, undefined, "2026-01-01")).toBe(17.5);
    expect(rateOn(null, [], "2026-01-01")).toBeNull();
  });
});

describe("laborRowOn", () => {
  it("picks the row for the day, whatever order they come in", () => {
    for (const rows of [[old, now], [now, old]]) {
      expect(laborRowOn(rows, "2026-12-19")?.id).toBe("old");
      expect(laborRowOn(rows, "2026-12-20")?.id).toBe("now");
      expect(laborRowOn(rows, "2025-12-01")?.id).toBe("old");
    }
    expect(laborRowOn([old], "2027-01-05")?.id).toBe("old");
    expect(laborRowOn([], "2027-01-05")).toBeNull();
  });
});

describe("materialsForVisit", () => {
  const ids = (day: string, saved: string[] = []) => materialsForVisit(all, day, (id) => saved.includes(id)).map((row) => row.id);
  it("lists each person once", () => {
    expect(ids("2026-12-18")).toEqual(["fuel", "old", "other"]);
    expect(ids("2026-12-21")).toEqual(["fuel", "now", "other"]);
  });
  it("lists a material once when its price has changed", () => {
    const infill = [
      { id: "new", name: "Infill", start_date: "2027-01-01", end_date: null },
      { id: "was", name: "Infill", start_date: "2026-01-01", end_date: "2026-12-31" },
    ];
    const on = (day: string, saved: string[] = []) => materialsForVisit([fuel, ...infill], day, (id) => saved.includes(id)).map((row) => row.id);
    expect(on("2026-12-31")).toEqual(["fuel", "was"]);
    expect(on("2027-01-01")).toEqual(["fuel", "new"]);
    expect(on("2027-01-03", ["was"])).toEqual(["fuel", "was"]);
  });
  it("keeps the row that already has time on it", () => {
    expect(ids("2026-12-21", ["old"])).toEqual(["fuel", "old", "other"]);
  });
});

describe("startDayProblem", () => {
  it("takes today or earlier, back to when the current rate started", () => {
    expect(startDayProblem("2026-12-20", "2027-01-01", "2026-01-01")).toBeNull();
    expect(startDayProblem("2027-01-02", "2027-01-01", null)).toContain("after today");
    expect(startDayProblem("2025-12-31", "2027-01-01", "2026-01-01")).toContain("2026-01-01");
    expect(startDayProblem("", "2027-01-01", null)).toContain("Pick the day");
  });
});
