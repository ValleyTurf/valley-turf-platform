import { describe, it, expect } from "vitest";
import { formatMinutes, learnVisitLength, onSiteMinutes, roundToQuarterHour, worthChanging } from "./visitLengthLogic";

const seg = (start: string, stop: string) => ({ startedAt: `2026-12-01T${start}:00Z`, stoppedAt: `2026-12-01T${stop}:00Z` });

describe("onSiteMinutes", () => {
  it("counts two people working the same time once", () => {
    expect(onSiteMinutes([seg("16:00", "17:00"), seg("16:10", "17:20")])).toBe(80);
  });
  it("leaves out a break between segments", () => {
    expect(onSiteMinutes([seg("16:00", "16:30"), seg("16:45", "17:15")])).toBe(60);
  });
  it("ignores broken segments", () => {
    expect(onSiteMinutes([seg("17:00", "16:00")])).toBe(0);
  });
});

describe("learnVisitLength", () => {
  it("uses the median of the recent usable visits, to the nearest 15 min", () => {
    expect(learnVisitLength([95, 80, 88, 400 * 3, 5])).toEqual({ minutes: 90, sampleCount: 3, samples: [95, 80, 88] });
  });
  it("needs at least 3 usable visits", () => {
    expect(learnVisitLength([90, 95])).toBeNull();
  });
});

describe("helpers", () => {
  it("rounds and formats", () => {
    expect(roundToQuarterHour(7)).toBe(15);
    expect(roundToQuarterHour(52)).toBe(45);
    expect(formatMinutes(90)).toBe("1 hr 30 min");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 hr");
  });
  it("only suggests a change of 15 minutes or more", () => {
    expect(worthChanging(60, 75)).toBe(true);
    expect(worthChanging(60, 60)).toBe(false);
  });
});
