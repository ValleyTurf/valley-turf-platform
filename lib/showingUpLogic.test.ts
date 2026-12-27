import { describe, expect, it } from "vitest";
import { byMonth, compareWindows, firstDay, judge, lastMonths, mapTrend, pickRivals, type MapScan } from "./showingUpLogic";

describe("showing up", () => {
  it("only calls a change when it's big enough and there's enough to go on", () => {
    expect(judge(3, 0)).toBe("early");
    expect(judge(9, 2)).toBe("early");
    expect(judge(20, 0)).toBe("better");
    expect(judge(110, 100)).toBe("better");
    expect(judge(105, 100)).toBe("same");
    expect(judge(90, 100)).toBe("worse");
    expect(judge(0, 12)).toBe("worse");
  });

  it("compares four full weeks with the four before", () => {
    const days = [
      { day: "2026-12-24", count: 100 }, // after the window
      { day: "2026-12-23", count: 1 },
      { day: "2026-11-26", count: 2 }, // first day of the window
      { day: "2026-11-25", count: 4 },
      { day: "2026-10-29", count: 8 }, // first day of the one before
      { day: "2026-10-28", count: 1000 },
    ];
    expect(compareWindows(days, "2026-12-23", "2026-08-01")).toEqual({ now: 3, before: 12, comparableOn: null });
  });

  it("doesn't call it growth when counting had only just started", () => {
    const days = [{ day: "2026-11-28", count: 100 }, { day: "2026-12-20", count: 6000 }];
    const result = compareWindows(days, "2026-12-23", firstDay(days));
    expect(result).toEqual({ now: 6100, before: null, comparableOn: "2027-01-22" });
    expect(judge(result.now, result.before)).toBe("early");
    // On that day the comparison opens up.
    expect(compareWindows(days, "2027-01-22", "2026-11-28").before).not.toBeNull();
    expect(compareWindows(days, "2027-01-21", "2026-11-28").before).toBeNull();
    expect(compareWindows([], "2026-12-23", null)).toEqual({ now: 0, before: null, comparableOn: null });
  });

  it("lists months across a new year", () => {
    expect(lastMonths("2027-02-10", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  it("leaves months before tracking blank, and later empty ones zero", () => {
    const months = ["2026-09", "2026-10", "2026-11", "2026-12"];
    expect(byMonth([{ day: "2026-10-03", count: 2 }, { day: "2026-10-09", count: 1 }, { day: "2026-12-01", count: 5 }], months).map((m) => m.value)).toEqual([null, 3, 0, 5]);
    expect(byMonth([], months).every((m) => m.value === null)).toBe(true);
  });

  const scan = (over: Partial<MapScan>): MapScan => ({ phrase: "a", area: "near", scannedAt: "2026-12-25T20:00", total: 10, top3: 0, found: 10, averageRank: 10, ...over });
  const day = (iso: string) => iso.slice(0, 10);

  it("averages the maps, comparing only searches scanned before", () => {
    const trend = mapTrend(
      [
        scan({}),
        scan({ scannedAt: "2026-12-25T08:00", averageRank: 1 }), // same day, earlier: ignored
        scan({ scannedAt: "2026-11-20T08:00", averageRank: 14 }),
        scan({ phrase: "new search", averageRank: 2 }),
        scan({ area: "wide", averageRank: 1 }), // the old map
      ],
      ["2026-11", "2026-12"],
      day
    );
    expect(trend).toEqual({ now: 10, before: 14, months: [{ month: "2026-11", value: 14 }, { month: "2026-12", value: 6 }] });
  });

  it("always keeps the picked competitors, once each", () => {
    expect(pickRivals(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
    const many = Array.from({ length: 20 }, (_, i) => `x${i}`);
    const picked = Array.from({ length: 12 }, (_, i) => `w${i}`);
    expect(pickRivals(picked, many)).toEqual([...picked, "x0", "x1"]);
  });

  it("works with one scan and none", () => {
    expect(mapTrend([scan({})], ["2026-12"], day)).toMatchObject({ now: 10, before: null });
    expect(mapTrend([], ["2026-12"], day)).toEqual({ now: null, before: null, months: [{ month: "2026-12", value: null }] });
  });
});
