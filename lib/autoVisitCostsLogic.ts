// Pure helpers for filling in job costs automatically (Ryan, 2026-12-20):
// Fuel from the Truck mileage log (Fuel is priced per mile) and Labor
// from job timers. No database here so it can be tested.
import { parseLaborEmployeeName } from "@/lib/laborMaterialName";

export type RateRow = {
  id: string;
  name: string;
  unit_cost: number | string | null;
  start_date: string | null;
  end_date: string | null;
};

// Is this rate row in effect on `date` (YYYY-MM-DD)? A rate that ended on
// a day still applies to that day.
export function rateAppliesOn(row: RateRow, date: string): boolean {
  if (row.start_date && row.start_date > date) return false;
  if (row.end_date && row.end_date < date) return false;
  return true;
}

// The Fuel rate in effect on `date` (latest start wins).
export function fuelRateOn(rows: RateRow[], date: string): RateRow | null {
  return latest(rows.filter((r) => r.name.trim().toLowerCase() === "fuel" && rateAppliesOn(r, date)));
}

// Each employee's Labor rate in effect on `date`, keyed by employee name.
export function laborRatesOn(rows: RateRow[], date: string): Map<string, RateRow> {
  const byName = new Map<string, RateRow[]>();
  for (const row of rows) {
    const employee = parseLaborEmployeeName(row.name);
    if (!employee || !rateAppliesOn(row, date)) continue;
    byName.set(employee, [...(byName.get(employee) ?? []), row]);
  }
  const result = new Map<string, RateRow>();
  for (const [name, list] of byName) {
    const pick = latest(list);
    if (pick) result.set(name, pick);
  }
  return result;
}

function latest(rows: RateRow[]): RateRow | null {
  if (rows.length === 0) return null;
  return [...rows].sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""))[0];
}

// Splits the day's driven miles evenly across the day's visits, to the
// tenth of a mile; the rounding leftover goes on the last visit so the
// visits add back up to the day's total.
export function splitMiles(totalMiles: number, visitIds: string[]): Map<string, number> {
  const result = new Map<string, number>();
  if (!(totalMiles > 0) || visitIds.length === 0) return result;
  const each = Math.floor((totalMiles / visitIds.length) * 10) / 10;
  let assigned = 0;
  visitIds.forEach((id, index) => {
    const share = index === visitIds.length - 1 ? Math.round((totalMiles - assigned) * 10) / 10 : each;
    assigned += share;
    result.set(id, share);
  });
  return result;
}

export type TimerSegment = {
  jobber_visit_id: string;
  user_id: string;
  started_at: string;
  stopped_at: string | null;
};

// Hours per visit per employee name from finished timer segments, to the
// hundredth of an hour.
export function timerHours(
  segments: TimerSegment[],
  nameByUserId: Map<string, string>
): Map<string, Map<string, number>> {
  const minutes = new Map<string, Map<string, number>>();
  for (const seg of segments) {
    if (!seg.stopped_at) continue;
    const name = nameByUserId.get(seg.user_id);
    if (!name) continue;
    const ms = new Date(seg.stopped_at).getTime() - new Date(seg.started_at).getTime();
    if (!Number.isFinite(ms) || ms <= 0) continue;
    const perVisit = minutes.get(seg.jobber_visit_id) ?? new Map<string, number>();
    perVisit.set(name, (perVisit.get(name) ?? 0) + ms / 60000);
    minutes.set(seg.jobber_visit_id, perVisit);
  }
  const hours = new Map<string, Map<string, number>>();
  for (const [visitId, perName] of minutes) {
    const out = new Map<string, number>();
    for (const [name, mins] of perName) {
      const h = Math.round((mins / 60) * 100) / 100;
      if (h > 0) out.set(name, h);
    }
    if (out.size > 0) hours.set(visitId, out);
  }
  return hours;
}
