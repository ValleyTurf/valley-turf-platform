// Pure helpers for the mileage log (no database, no Google calls). The
// server half is lib/mileageLog.ts.

export type MileageVisit = {
  visitId: string;
  clientId: string | null;
  customerName: string | null;
  completedAt: string; // ISO timestamp
};

// Phoenix is UTC-7 all year (no daylight saving). A calendar day there runs
// from 07:00 UTC to 07:00 UTC the next day.
export function phoenixDayBounds(date: string): { startIso: string; endIso: string } {
  const start = new Date(`${date}T07:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

// Visits in the order they were actually finished, which is the order the
// truck drove them.
export function orderByCompletion<T extends { completedAt: string }>(visits: T[]): T[] {
  return [...visits].sort((a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime());
}

// Several visits in a row at the same customer are one stop, not extra
// driving.
export function collapseRepeatStops<T extends { clientId: string | null }>(visits: T[]): T[] {
  const out: T[] = [];

  for (const visit of visits) {
    const previous = out[out.length - 1];
    if (previous && visit.clientId && previous.clientId === visit.clientId) continue;
    out.push(visit);
  }

  return out;
}

export function roundMiles(value: number): number {
  return Math.round(value * 10) / 10;
}

export function routeDescription(names: Array<string | null>): string {
  const stops = names.map((name) => name?.trim() || "Customer");
  return ["Home", ...stops, "Home"].join(" > ");
}

export const DEFAULT_PURPOSE = "Customer service visits";

export function csvEscape(value: string | number | null | undefined): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export type MileageCsvRow = {
  tripDate: string;
  kind: string;
  miles: number;
  purpose: string;
  description: string | null;
  incomplete: boolean;
};

export function mileageCsv(rows: MileageCsvRow[]): string {
  const header = ["Date", "Type", "Miles", "Business purpose", "Route / details", "Note"];

  const lines = rows.map((r) =>
    [
      r.tripDate,
      r.kind === "route" ? "Daily route" : "Added trip",
      r.miles.toFixed(1),
      r.purpose,
      r.description ?? "",
      r.incomplete ? "Some drives could not be measured; miles may be low" : "",
    ]
      .map(csvEscape)
      .join(",")
  );

  return [header.join(","), ...lines].join("\n") + "\n";
}
