// Which hourly rate applied on which day. Each rate is a dated
// "Labor - <name>" row in materials; a raise ends one row and starts the
// next. Pure, so it's tested.
import { parseLaborEmployeeName } from "@/lib/laborMaterialName";

type Dated = { start_date?: string | null; end_date?: string | null };
export type PastRate = { rate: number; end_date: string };

// The rate on a day: the one that ended soonest on or after it, or today's
// rate when none did.
export function rateOn(current: number | null, past: PastRate[] | undefined, day: string): number | null {
  const ended = (past ?? []).filter((row) => day <= row.end_date).sort((a, b) => a.end_date.localeCompare(b.end_date));
  return ended.length > 0 ? ended[0].rate : current;
}

// One person's row for a day. Days outside every row get the closest one.
export function laborRowOn<T extends Dated>(rows: T[], day: string): T | null {
  const byStart = [...rows].sort((a, b) => (a.start_date ?? "").localeCompare(b.start_date ?? ""));
  const started = byStart.filter((row) => (row.start_date ?? "") <= day);
  const covering = started.filter((row) => !row.end_date || day <= row.end_date);
  return covering.at(-1) ?? started.at(-1) ?? byStart[0] ?? null;
}

export function laborRowsByName<T extends { name: string | null }>(materials: T[]): Map<string, T[]> {
  const byName = new Map<string, T[]>();
  for (const row of materials) {
    const name = parseLaborEmployeeName(row.name);
    if (name) byName.set(name, [...(byName.get(name) ?? []), row]);
  }
  return byName;
}

// What to list for a visit: each person and each material once, at the price
// for that day, or on the row that already has an amount saved to it. A new
// price for infill is a second row called Infill, the same as a raise.
export function materialsForVisit<T extends Dated & { id: string; name: string }>(
  materials: T[],
  day: string,
  isSaved: (materialId: string) => boolean
): T[] {
  const hidden = new Set<string>();
  const byName = new Map<string, T[]>();
  for (const row of materials) {
    const name = (parseLaborEmployeeName(row.name) ?? row.name).trim().toLowerCase();
    byName.set(name, [...(byName.get(name) ?? []), row]);
  }
  for (const rows of byName.values()) {
    if (rows.length < 2) continue;
    const saved = rows.filter((row) => isSaved(row.id));
    const keep = saved.length > 0 ? saved : [laborRowOn(rows, day)];
    for (const row of rows) if (!keep.includes(row)) hidden.add(row.id);
  }
  return hidden.size === 0 ? materials : materials.filter((row) => !hidden.has(row.id));
}

// Why a new rate can't start that day, or null.
export function startDayProblem(startsOn: string, today: string, currentSince: string | null): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return "Pick the day the new rate starts.";
  if (startsOn > today) return "The new rate can't start after today. Change it on the day it starts.";
  if (currentSince && startsOn < currentSince) return `The current rate only started ${currentSince}. Pick that day or later.`;
  return null;
}
