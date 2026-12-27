// How We're Showing Up (Ryan, 2026-12-26): one page that says whether
// people are finding the business more or less than before. Pure helpers;
// lib/showingUp.ts loads the numbers.
import { averageSpot, isAreaKey, onePerDay, type RankSummary } from "@/lib/mapRankingsLogic";

// Four full weeks against the four before, so weekends never tilt it.
export const WINDOW_DAYS = 28;

// Below this, one busy day looks like a trend.
const ENOUGH = 10;
const REAL_CHANGE = 0.1;

export type Verdict = "better" | "worse" | "same" | "early";

export function judge(now: number, before: number | null): Verdict {
  if (before === null) return "early";
  if (Math.max(now, before) < ENOUGH) return "early";
  if (before === 0) return "better";
  const change = (now - before) / before;
  if (change >= REAL_CHANGE) return "better";
  return change <= -REAL_CHANGE ? "worse" : "same";
}

export type DayCount = { day: string; count: number };

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export type Compared = {
  now: number;
  // null when counting started partway through those four weeks.
  before: number | null;
  // Then, the first day there will be a full four weeks to compare with.
  comparableOn: string | null;
};

// The last 28 days that are complete, ending on lastDay, and the 28
// before. trackedSince is the first day anything was counted: Google had
// no numbers for the site until late November, and calling that zero made
// December look like a jump (2026-12-26).
export function compareWindows(days: DayCount[], lastDay: string, trackedSince: string | null): Compared {
  const start = addDays(lastDay, -(WINDOW_DAYS - 1));
  const beforeStart = addDays(start, -WINDOW_DAYS);
  let now = 0;
  let before = 0;
  for (const d of days) {
    if (d.day >= start && d.day <= lastDay) now += d.count;
    else if (d.day >= beforeStart && d.day < start) before += d.count;
  }
  if (trackedSince === null || trackedSince > beforeStart) {
    return { now, before: null, comparableOn: trackedSince && addDays(trackedSince, WINDOW_DAYS * 2 - 1) };
  }
  return { now, before, comparableOn: null };
}

export function firstDay(days: DayCount[]): string | null {
  return days.filter((d) => d.count > 0).map((d) => d.day).sort()[0] ?? null;
}

// "2026-12", oldest first, ending with today's month.
export function lastMonths(today: string, count: number): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1)).toISOString().slice(0, 7)
  );
}

export type MonthValue = { month: string; value: number | null };

// Months before anything was ever counted are blank, not zero.
export function byMonth(days: DayCount[], months: string[]): MonthValue[] {
  const totals = new Map<string, number>();
  for (const d of days) totals.set(d.day.slice(0, 7), (totals.get(d.day.slice(0, 7)) ?? 0) + d.count);
  const first = [...totals].filter(([, n]) => n > 0).map(([m]) => m).sort()[0];
  return months.map((month) => ({ month, value: first && month >= first ? totals.get(month) ?? 0 : null }));
}

export type MapScan = RankSummary & { phrase: string; area: string; scannedAt: string };

export type MapTrend = {
  now: number | null;
  // Same searches and maps, from their scan before this one.
  before: number | null;
  months: MonthValue[];
};

const mean = (values: number[]) => (values.length ? values.reduce((t, v) => t + v, 0) / values.length : null);

// One number for Google Maps: the average spot over every search and map.
// Before and after only use searches that have both, so adding a new
// search never looks like a change.
export function mapTrend(scans: MapScan[], months: string[], dayOf: (iso: string) => string): MapTrend {
  const lists = new Map<string, MapScan[]>();
  for (const s of scans) {
    if (!isAreaKey(s.area)) continue;
    const key = `${s.phrase}|${s.area}`;
    lists.set(key, [...(lists.get(key) ?? []), s]);
  }
  const daily = [...lists.values()].map((list) =>
    onePerDay([...list].sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)), dayOf)
  );
  const pairs = daily.filter((list) => list.length > 1);

  return {
    now: mean((pairs.length ? pairs : daily).map((list) => averageSpot(list[0]))),
    before: mean(pairs.map((list) => averageSpot(list[1]))),
    months: months.map((month) => ({
      month,
      value: mean(
        daily.flatMap((list) => {
          const scan = list.find((s) => dayOf(s.scannedAt).startsWith(month));
          return scan ? [averageSpot(scan)] : [];
        })
      ),
    })),
  };
}

// Each company in the comparison is one Google lookup (1,000 free a month).
export const MOST_WATCHED = 12;
const MOST_LEADERS = 8;
export const MOST_COMPARED = 14;

// Everyone picked by hand, then map leaders in whatever room is left.
export function pickRivals(watched: string[], leaders: string[]): string[] {
  return [...new Set([...watched.slice(0, MOST_WATCHED), ...leaders.slice(0, MOST_LEADERS)])].slice(0, MOST_COMPARED);
}
