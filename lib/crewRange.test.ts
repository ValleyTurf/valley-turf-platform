import { describe, expect, it } from "vitest";
import { daysIn, parseCrewRange } from "./crewRange";

describe("parseCrewRange", () => {
  it("reads a pay period by its first day", () => {
    expect(parseCrewRange("2026-12-16", "2027-01-01")).toMatchObject({ startDate: "2026-12-16", endDate: "2026-12-31", isPayPeriod: true });
  });

  it("works out stretches of days, across a new year too", () => {
    expect(parseCrewRange("last-7-days", "2027-01-01")).toMatchObject({ startDate: "2026-12-26", endDate: "2027-01-01", isPayPeriod: false });
    expect(parseCrewRange("last-month", "2027-01-01")).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-31" });
    expect(parseCrewRange("this-month", "2027-03-15")).toMatchObject({ startDate: "2027-03-01", endDate: "2027-03-15" });
    expect(daysIn(parseCrewRange("last-90-days", "2027-01-01"))).toHaveLength(90);
  });

  it("falls back to a pay period", () => {
    expect(parseCrewRange("nonsense", "2027-01-01").isPayPeriod).toBe(true);
  });

  it("lists every day", () => {
    expect(daysIn({ startDate: "2026-12-30", endDate: "2027-01-02" })).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});
