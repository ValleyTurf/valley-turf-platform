// Google Maps rankings by location (Ryan, 2026-12-26): where Valley Turf
// Revival comes up when someone searches from each dot on a grid. Pure
// logic, shared by the scan, the page and the tests; the Google calls are
// in lib/mapRankings.ts.

export type LatLng = { lat: number; lng: number };

export type AreaKey = "near" | "valley";

export type Area = { label: string; center: LatLng; rows: number; cols: number; spacingMiles: number };

export const AREAS: Record<AreaKey, Area> = {
  // Queen Creek and San Tan Valley.
  near: { label: "Close to home", center: { lat: 33.225, lng: -111.6 }, rows: 9, cols: 9, spacingMiles: 1.5 },
  // Casa Grande up to north Phoenix and north Scottsdale. Drawn from where
  // customers are (2026-12-26): the first version ("wide" in old scans)
  // stopped short of north Phoenix, where about 60 of them live.
  valley: { label: "Whole service area", center: { lat: 33.35, lng: -111.77 }, rows: 22, cols: 16, spacingMiles: 3 },
};

export function isAreaKey(value: unknown): value is AreaKey {
  return value === "near" || value === "valley";
}

// Middles of the places served, for naming dots and leaving out desert.
// Spread-out ones get several. The west side isn't here: Ryan says it's
// too far.
const CITY_CENTERS: { city: string; lat: number; lng: number }[] = [
  { city: "Queen Creek", lat: 33.2487, lng: -111.6343 },
  { city: "San Tan Valley", lat: 33.174, lng: -111.554 },
  { city: "Gilbert", lat: 33.345, lng: -111.76 },
  { city: "Gilbert", lat: 33.27, lng: -111.73 },
  { city: "Chandler", lat: 33.29, lng: -111.86 },
  { city: "Chandler", lat: 33.225, lng: -111.86 },
  { city: "Mesa", lat: 33.4152, lng: -111.8315 },
  { city: "Mesa", lat: 33.43, lng: -111.69 },
  { city: "Mesa", lat: 33.35, lng: -111.63 },
  { city: "Tempe", lat: 33.39, lng: -111.93 },
  { city: "Apache Junction", lat: 33.4151, lng: -111.5496 },
  { city: "Maricopa", lat: 33.0581, lng: -112.0476 },
  { city: "Florence", lat: 33.0314, lng: -111.3873 },
  { city: "Coolidge", lat: 32.9779, lng: -111.5176 },
  { city: "Casa Grande", lat: 32.8795, lng: -111.7574 },
  { city: "Phoenix", lat: 33.4484, lng: -112.074 },
  { city: "Phoenix", lat: 33.51, lng: -112.01 },
  { city: "Phoenix", lat: 33.33, lng: -111.99 },
  { city: "North Phoenix", lat: 33.59, lng: -112.06 },
  { city: "North Phoenix", lat: 33.62, lng: -111.99 },
  { city: "North Phoenix", lat: 33.69, lng: -111.99 },
  { city: "North Phoenix", lat: 33.69, lng: -112.09 },
  { city: "North Phoenix", lat: 33.76, lng: -112.09 },
  { city: "Paradise Valley", lat: 33.5312, lng: -111.9425 },
  { city: "Scottsdale", lat: 33.4942, lng: -111.9 },
  { city: "Scottsdale", lat: 33.59, lng: -111.88 },
  { city: "North Scottsdale", lat: 33.69, lng: -111.87 },
  { city: "North Scottsdale", lat: 33.76, lng: -111.87 },
  { city: "Fountain Hills", lat: 33.6117, lng: -111.7174 },
];

const MILES_PER_DEGREE = 69;
// Farther than this from every city is open desert: nobody is searching
// for turf cleaning there, so it isn't scanned.
const CITY_REACH_MILES = 5;

function milesBetween(a: LatLng, b: LatLng): number {
  const x = (a.lng - b.lng) * MILES_PER_DEGREE * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = (a.lat - b.lat) * MILES_PER_DEGREE;
  return Math.hypot(x, y);
}

export function nearestCity(point: LatLng): string | null {
  let best: { city: string; miles: number } | null = null;
  for (const c of CITY_CENTERS) {
    const miles = milesBetween(point, c);
    if (!best || miles < best.miles) best = { city: c.city, miles };
  }
  return best && best.miles <= CITY_REACH_MILES ? best.city : null;
}

// The dots for one view, top left to bottom right.
export function gridPoints(area: AreaKey): LatLng[] {
  const { center, rows, cols, spacingMiles } = AREAS[area];
  const latStep = spacingMiles / MILES_PER_DEGREE;
  const lngStep = spacingMiles / (MILES_PER_DEGREE * Math.cos((center.lat * Math.PI) / 180));
  const points: LatLng[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const point = {
        lat: Number((center.lat + ((rows - 1) / 2 - row) * latStep).toFixed(5)),
        lng: Number((center.lng + (col - (cols - 1) / 2) * lngStep).toFixed(5)),
      };
      if (nearestCity(point)) points.push(point);
    }
  }
  return points;
}

// Google gives 20 results at a time. Past that nobody scrolls, so "not in
// the first 20" is as deep as this looks.
export const DEEPEST = 20;

// rank null = not in the first 20. failed = Google didn't answer for this
// dot, so it isn't counted either way. top = the first few place ids, in
// order (ids are the only thing Google lets anyone keep).
export type RankPoint = LatLng & { rank: number | null; top: string[]; failed?: boolean };

export const TOP_KEPT = 5;

export function toRankPoint(point: LatLng, placeIds: string[], ourId: string): RankPoint {
  const index = placeIds.slice(0, DEEPEST).indexOf(ourId);
  return { ...point, rank: index === -1 ? null : index + 1, top: placeIds.slice(0, TOP_KEPT) };
}

export type RankSummary = { total: number; top3: number; found: number; averageRank: number | null };

export function summarize(points: Pick<RankPoint, "rank" | "failed">[]): RankSummary {
  const counted = points.filter((p) => !p.failed);
  const ranks = counted.map((p) => p.rank).filter((r): r is number => r !== null);
  return {
    total: counted.length,
    top3: ranks.filter((r) => r <= 3).length,
    found: ranks.length,
    averageRank: ranks.length ? Number((ranks.reduce((t, r) => t + r, 0) / ranks.length).toFixed(1)) : null,
  };
}

export function percent(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

export type Band = "top" | "good" | "low" | "poor";

export function rankBand(rank: number | null): Band {
  if (rank === null || rank > 10) return "poor";
  if (rank <= 3) return "top";
  if (rank <= 6) return "good";
  return "low";
}

// Not coming up at all counts as one past the deepest, so dropping off the
// list reads as worse and climbing onto it reads as better. An average of
// only the dots where we're found does the opposite.
const NOT_FOUND = DEEPEST + 1;

export function averageSpot(s: RankSummary): number {
  return s.total ? ((s.averageRank ?? 0) * s.found + NOT_FOUND * (s.total - s.found)) / s.total : NOT_FOUND;
}

export function formatSpot(average: number): string {
  return average >= DEEPEST + 0.5 ? "20+" : average.toFixed(1);
}

export type CityRank = RankSummary & { city: string };

// Weakest first, so the places to work on are at the top.
export function byCity(points: RankPoint[]): CityRank[] {
  const groups = new Map<string, RankPoint[]>();
  for (const p of points) {
    const city = nearestCity(p);
    if (city) groups.set(city, [...(groups.get(city) ?? []), p]);
  }
  return [...groups.entries()]
    .map(([city, list]) => ({ city, ...summarize(list) }))
    .filter((c) => c.total > 0)
    .sort((a, b) => averageSpot(b) - averageSpot(a) || a.city.localeCompare(b.city));
}

// ---- Better or worse ----

// Smaller moves than this, on average, are Google's normal wiggle.
const REAL_CHANGE = 0.5;

export type Direction = "better" | "worse" | "same";

export function direction(change: number): Direction {
  if (change >= REAL_CHANGE) return "better";
  return change <= -REAL_CHANGE ? "worse" : "same";
}

export type Comparison = {
  // One for each dot now: spots gained (+) or lost (-), null if that dot
  // wasn't in the earlier scan.
  changes: (number | null)[];
  // Where each dot was. undefined = not in the earlier scan.
  before: (number | null | undefined)[];
  up: number;
  down: number;
  same: number;
  average: number;
  // Percentage points, over the dots in both.
  top3: number;
  found: number;
  cities: Record<string, number>;
};

// Dots are matched by where they are, so a redrawn map only compares the
// ones it still shares. null = nothing in common.
export function compareScans(now: RankPoint[], earlier: RankPoint[]): Comparison | null {
  const key = (p: LatLng) => `${p.lat},${p.lng}`;
  const old = new Map(earlier.filter((p) => !p.failed).map((p) => [key(p), p]));
  const spot = (rank: number | null) => rank ?? NOT_FOUND;

  const pairs = now.map((p) => ({ p, was: p.failed ? undefined : old.get(key(p)) }));
  const changes = pairs.map(({ p, was }) => (was ? spot(was.rank) - spot(p.rank) : null));
  const shared = pairs.filter((x): x is { p: RankPoint; was: RankPoint } => x.was !== undefined);
  if (shared.length === 0) return null;

  const mean = (values: number[]) => Number((values.reduce((t, v) => t + v, 0) / values.length).toFixed(1));
  const moved = changes.filter((c): c is number => c !== null);
  const nowSum = summarize(shared.map((x) => x.p));
  const oldSum = summarize(shared.map((x) => x.was));

  const byName = new Map<string, number[]>();
  pairs.forEach(({ p }, i) => {
    const city = nearestCity(p);
    const change = changes[i];
    if (city && change !== null) byName.set(city, [...(byName.get(city) ?? []), change]);
  });

  return {
    changes,
    before: pairs.map(({ was }) => (was ? was.rank : undefined)),
    up: moved.filter((c) => c > 0).length,
    down: moved.filter((c) => c < 0).length,
    same: moved.filter((c) => c === 0).length,
    average: mean(moved),
    top3: percent(nowSum.top3, nowSum.total) - percent(oldSum.top3, oldSum.total),
    found: percent(nowSum.found, nowSum.total) - percent(oldSum.found, oldSum.total),
    cities: Object.fromEntries([...byName].map(([city, list]) => [city, mean(list)])),
  };
}

// Newest first in, newest first out. Scanning twice in a day keeps only the
// later one, so "since last scan" means since an earlier day.
export function onePerDay<T extends { scannedAt: string }>(scans: T[], dayOf: (iso: string) => string): T[] {
  const seen = new Set<string>();
  return scans.filter((s) => {
    const day = dayOf(s.scannedAt);
    if (seen.has(day)) return false;
    seen.add(day);
    return true;
  });
}

export type Leader = { placeId: string; spots: number };

// Who holds the top 3 most often, not counting us.
export function leaders(points: RankPoint[], ourId: string, limit = TOP_KEPT): Leader[] {
  const counts = new Map<string, number>();
  for (const p of points) {
    for (const id of p.top.slice(0, 3)) if (id !== ourId) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([placeId, spots]) => ({ placeId, spots }))
    .sort((a, b) => b.spots - a.spots || a.placeId.localeCompare(b.placeId))
    .slice(0, limit);
}

export const MAX_PHRASES = 6;

export function cleanPhrase(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const phrase = raw.toLowerCase().replace(/[^\p{L}\p{N}' &-]/gu, " ").replace(/\s+/g, " ").trim();
  return phrase.length >= 3 && phrase.length <= 60 ? phrase : null;
}

// Naming a city makes Google search that city from every dot, so the whole
// map would come back the same.
export function cityInPhrase(phrase: string): string | null {
  const names = new Set(CITY_CENTERS.map((c) => c.city));
  return [...names].find((name) => ` ${phrase} `.includes(` ${name.toLowerCase()} `)) ?? null;
}

// The scheduled job checks weekly and scans when the last one is about a
// month old.
export const SCAN_EVERY_DAYS = 27;

export function scanIsDue(lastScannedAt: string | null, now: Date): boolean {
  if (!lastScannedAt) return true;
  return now.getTime() - new Date(lastScannedAt).getTime() >= SCAN_EVERY_DAYS * 86_400_000;
}
