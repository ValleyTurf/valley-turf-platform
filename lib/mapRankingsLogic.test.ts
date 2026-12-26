import { describe, expect, it } from "vitest";
import {
  AREAS,
  averageSpot,
  byCity,
  cityInPhrase,
  cleanPhrase,
  compareScans,
  direction,
  formatSpot,
  gridPoints,
  leaders,
  nearestCity,
  onePerDay,
  rankBand,
  scanIsDue,
  summarize,
  toRankPoint,
  type AreaKey,
  type RankPoint,
} from "./mapRankingsLogic";

const US = "ours";
const GILBERT = { lat: 33.345, lng: -111.76 };
const QUEEN_CREEK = { lat: 33.2487, lng: -111.6343 };
const dot = (over: Partial<RankPoint> = {}): RankPoint => ({ ...GILBERT, rank: 1, top: [], ...over });

describe("map rankings", () => {
  it("covers the cities on the website and skips open desert", () => {
    const cities = (area: AreaKey) => new Set(gridPoints(area).map(nearestCity));
    expect(cities("near")).toContain("Queen Creek");
    expect(cities("near")).toContain("San Tan Valley");
    for (const city of [
      "Gilbert", "Chandler", "Mesa", "Tempe", "Phoenix", "North Phoenix", "Paradise Valley", "Scottsdale",
      "North Scottsdale", "Fountain Hills", "Apache Junction", "Maricopa", "Florence", "Coolidge", "Casa Grande",
    ]) {
      expect(cities("valley")).toContain(city);
    }
    for (const area of Object.keys(AREAS) as AreaKey[]) {
      const points = gridPoints(area);
      expect(cities(area)).not.toContain(null);
      // Few enough to finish well inside one request.
      expect(points.length).toBeGreaterThan(40);
      expect(points.length).toBeLessThan(230);
    }
    expect(nearestCity({ lat: 33.45, lng: -111.3 })).toBeNull();
  });

  it("has a dot near where customers are, with no holes", () => {
    const places = {
      desertRidge: [33.7, -112.0],
      norterra: [33.76, -112.1],
      moonValley: [33.61, -112.08],
      paradiseValleyVillage: [33.61, -112.0],
      arcadia: [33.5, -111.98],
      paradiseValley: [33.55, -111.96],
      ahwatukee: [33.32, -112.0],
      northScottsdale: [33.72, -111.86],
      sunLakes: [33.21, -111.87],
      goldCanyon: [33.37, -111.47],
      casaGrande: [32.88, -111.75],
    };
    const dots = gridPoints("valley");
    const far = Object.entries(places).filter(
      ([, [lat, lng]]) => !dots.some((d) => Math.hypot((d.lat - lat) * 69, (d.lng - lng) * 57.6) <= 2.3)
    );
    expect(far.map(([name]) => name)).toEqual([]);
  });

  it("reads our spot from Google's order", () => {
    expect(toRankPoint(GILBERT, ["a", "b", US, "c", "d", "e"], US)).toEqual({ ...GILBERT, rank: 3, top: ["a", "b", US, "c", "d"] });
    expect(toRankPoint(GILBERT, ["a"], US).rank).toBeNull();
    expect(toRankPoint(GILBERT, [], US)).toEqual({ ...GILBERT, rank: null, top: [] });
    expect(toRankPoint(GILBERT, [...Array.from({ length: 20 }, (_, i) => `x${i}`), US], US).rank).toBeNull();
  });

  it("adds up a scan without counting dots Google skipped", () => {
    const points = [dot({ rank: 1 }), dot({ rank: 4 }), dot({ rank: null }), dot({ rank: null, failed: true })];
    expect(summarize(points)).toEqual({ total: 3, top3: 1, found: 2, averageRank: 2.5 });
    expect(summarize([])).toEqual({ total: 0, top3: 0, found: 0, averageRank: null });
  });

  it("puts the weakest city first", () => {
    const rows = byCity([dot({ rank: 9 }), dot({ rank: null }), dot({ ...QUEEN_CREEK, rank: 1 }), dot({ ...QUEEN_CREEK, rank: 2 })]);
    expect(rows.map((r) => r.city)).toEqual(["Gilbert", "Queen Creek"]);
    expect(rows[1]).toMatchObject({ total: 2, top3: 2, averageRank: 1.5 });
  });

  it("finds who holds the top 3, leaving us out", () => {
    const points = [dot({ top: ["a", US, "b", "c"] }), dot({ top: ["a", "b", "c", US] })];
    expect(leaders(points, US)).toEqual([
      { placeId: "a", spots: 2 },
      { placeId: "b", spots: 2 },
      { placeId: "c", spots: 1 },
    ]);
  });

  it("colors by how far down we are", () => {
    expect([1, 3, 4, 6, 7, 10, 11, null].map(rankBand)).toEqual(["top", "top", "good", "good", "low", "low", "poor", "poor"]);
  });

  it("cleans searches and catches city names", () => {
    expect(cleanPhrase("  Pet  Turf\nCleaning! ")).toBe("pet turf cleaning");
    expect(cleanPhrase("ab")).toBeNull();
    expect(cleanPhrase(5)).toBeNull();
    expect(cityInPhrase("turf cleaning queen creek az")).toBe("Queen Creek");
    expect(cityInPhrase("turf cleaning near me")).toBeNull();
  });

  it("repeats about once a month, on the weekly check", () => {
    const now = new Date("2027-01-24T10:40:00Z");
    expect(scanIsDue(null, now)).toBe(true);
    expect(scanIsDue("2026-12-27T10:41:00Z", now)).toBe(true);
    expect(scanIsDue("2027-01-03T10:41:00Z", now)).toBe(false);
  });

  it("averages with missing dots counted as worst, so falling off never looks better", () => {
    const before = summarize([dot({ rank: 5 }), dot({ rank: 20 })]);
    const after = summarize([dot({ rank: 5 }), dot({ rank: null })]);
    expect(averageSpot(before)).toBe(12.5);
    expect(averageSpot(after)).toBe(13);
    expect(formatSpot(averageSpot(after))).toBe("13.0");
    expect(formatSpot(averageSpot(summarize([dot({ rank: null })])))).toBe("20+");
  });

  it("says which dots went up, down or stayed", () => {
    const at = (lat: number, rank: number | null, failed?: boolean) => dot({ lat, rank, failed });
    const earlier = [at(33.34, 9), at(33.345, 2), at(33.35, null), at(33.355, 4), at(33.36, 7, true)];
    const now = [at(33.34, 6), at(33.345, null), at(33.35, 18), at(33.355, 4), at(33.36, 7), at(33.365, 1)];
    const result = compareScans(now, earlier)!;
    expect(result.changes).toEqual([3, -19, 3, 0, null, null]);
    expect(result.before).toEqual([9, 2, null, 4, undefined, undefined]);
    expect([result.up, result.down, result.same]).toEqual([2, 1, 1]);
    expect(result.average).toBe(-3.3);
    expect(result.top3).toBe(-25);
    expect(result.found).toBe(0);
    expect(result.cities).toEqual({ Gilbert: -3.3 });
    expect(compareScans(now, [])).toBeNull();
  });

  it("doesn't call a small wiggle a trend", () => {
    expect([0.4, 0.5, -0.4, -0.5, 0].map(direction)).toEqual(["same", "better", "same", "worse", "same"]);
  });

  it("keeps the last scan of each day", () => {
    const scans = ["2027-01-02T20:00", "2027-01-02T10:00", "2026-12-25T10:00"].map((scannedAt) => ({ scannedAt }));
    expect(onePerDay(scans, (iso) => iso.slice(0, 10)).map((s) => s.scannedAt)).toEqual(["2027-01-02T20:00", "2026-12-25T10:00"]);
  });
});
