import { describe, expect, it } from "vitest";
import { describeVisit } from "./portalLogic";
import { hasSetTime, timeParts, timePlus, usualMinutes } from "./visitTime";

describe("visits with no time set", () => {
  it("knows a Phoenix midnight start isn't a real time", () => {
    expect(hasSetTime("2027-01-01T07:00:00+00:00")).toBe(false);
    expect(hasSetTime("2027-01-01T00:00:00-07:00")).toBe(false);
    expect(hasSetTime("2026-12-27T16:45:00+00:00")).toBe(true);
    expect(hasSetTime("2027-01-02T00:00:00+00:00")).toBe(true); // 5 PM here
    expect(hasSetTime(null)).toBe(false);
    expect(hasSetTime("nope")).toBe(false);
    expect(timeParts("2027-01-01T07:00:00Z")).toEqual({});
  });

  it("tells the customer the day and leaves the time off", () => {
    const now = new Date("2026-12-31T18:00:00Z");
    expect(describeVisit("2027-01-01T07:00:00Z", now)?.label).toBe("Friday, Jan 1");
    expect(describeVisit("2027-01-01T16:00:00Z", now)?.label).toBe("Friday, Jan 1 at 9:00 AM");
  });
});

describe("picking a time for a visit", () => {
  it("adds the visit's length to the start", () => {
    expect(timePlus("14:30", 45)).toBe("15:15");
    expect(timePlus("09:00", 90)).toBe("10:30");
    expect(timePlus("23:30", 60)).toBe("23:59");
  });
  it("doesn't believe a 24 hour visit", () => {
    expect([30, 1440, 1439, 0].map(usualMinutes)).toEqual([30, 60, 60, 60]);
  });
});
