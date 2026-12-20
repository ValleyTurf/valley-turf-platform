import { describe, it, expect } from "vitest";
import { fuelRateOn, laborRatesOn, splitMiles, timerHours, rateAppliesOn } from "./autoVisitCostsLogic";

const rows = [
  { id: "f1", name: "Fuel", unit_cost: 0.5, start_date: "2026-01-01", end_date: "2026-11-30" },
  { id: "f2", name: "Fuel", unit_cost: 0.6, start_date: "2026-12-01", end_date: null },
  { id: "l1", name: "Labor - Finnley", unit_cost: 18, start_date: null, end_date: null },
  { id: "l2", name: "Labor \u2014 Ryan", unit_cost: 25, start_date: null, end_date: "2026-06-30" },
  { id: "l3", name: "Labor - Ryan", unit_cost: 30, start_date: "2026-07-01", end_date: null },
];

describe("rates", () => {
  it("picks the rate in effect on the day", () => {
    expect(fuelRateOn(rows, "2026-11-30")?.id).toBe("f1");
    expect(fuelRateOn(rows, "2026-12-15")?.id).toBe("f2");
    const labor = laborRatesOn(rows, "2026-12-15");
    expect(labor.get("Ryan")?.id).toBe("l3");
    expect(labor.get("Finnley")?.id).toBe("l1");
    expect(rateAppliesOn(rows[1], "2026-11-30")).toBe(false);
  });
});

describe("splitMiles", () => {
  it("splits evenly and adds back up", () => {
    const m = splitMiles(25, ["a", "b", "c"]);
    expect(m.get("a")).toBe(8.3);
    expect(m.get("b")).toBe(8.3);
    expect(m.get("c")).toBe(8.4);
    expect(splitMiles(0, ["a"]).size).toBe(0);
  });
});

describe("timerHours", () => {
  it("sums finished segments per visit and employee", () => {
    const h = timerHours(
      [
        { jobber_visit_id: "v1", user_id: "u1", started_at: "2026-12-15T15:00:00Z", stopped_at: "2026-12-15T15:45:00Z" },
        { jobber_visit_id: "v1", user_id: "u1", started_at: "2026-12-15T16:00:00Z", stopped_at: "2026-12-15T16:15:00Z" },
        { jobber_visit_id: "v1", user_id: "u2", started_at: "2026-12-15T15:00:00Z", stopped_at: null },
      ],
      new Map([["u1", "Finnley"], ["u2", "Ryan"]])
    );
    expect(h.get("v1")?.get("Finnley")).toBe(1);
    expect(h.get("v1")?.has("Ryan")).toBe(false);
  });
});
