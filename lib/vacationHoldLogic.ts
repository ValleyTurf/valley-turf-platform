// Vacation hold rules (migration 140), kept free of database calls so
// they can be tested. Dates are Phoenix calendar days, YYYY-MM-DD.

export const MAX_HOLD_DAYS = 180;

export type HoldWindow = { startDate: string; endDate: string };

export type HoldStatus = "upcoming" | "active" | "ended";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysTo(date: string, days: number): string {
  return new Date(toUtc(date) + days * 86400000).toISOString().slice(0, 10);
}

export function daysInclusive(startDate: string, endDate: string): number {
  return Math.round((toUtc(endDate) - toUtc(startDate)) / 86400000) + 1;
}

// Returns an error message, or null when the dates are fine.
export function validateHoldDates(startDate: string, endDate: string, today: string): string | null {
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) return "Pick a start and end date.";
  if (endDate < startDate) return "The end date is before the start date.";
  if (endDate < today) return "That hold is already over.";
  if (daysInclusive(startDate, endDate) > MAX_HOLD_DAYS) {
    return `A hold can be at most ${MAX_HOLD_DAYS} days. For longer, cancel the job instead.`;
  }
  return null;
}

export function holdStatus(hold: HoldWindow, today: string): HoldStatus {
  if (hold.endDate < today) return "ended";
  if (hold.startDate > today) return "upcoming";
  return "active";
}

export function isDateHeld(date: string, holds: HoldWindow[]): boolean {
  return holds.some((hold) => date >= hold.startDate && date <= hold.endDate);
}

// Two holds for the same customer shouldn't overlap.
export function overlapsAny(window: HoldWindow, holds: HoldWindow[]): boolean {
  return holds.some((hold) => window.startDate <= hold.endDate && window.endDate >= hold.startDate);
}

// Pay-ahead share of a flat monthly price when part of the month is on
// hold: the month's normal visits minus the held ones, over the normal
// visits. 1 when nothing is held (or the month has no normal visits).
export function heldShare(
  normalDates: string[],
  holds: HoldWindow[]
): { normal: number; kept: number; share: number } {
  const normal = normalDates.length;
  if (normal === 0) return { normal, kept: 0, share: 1 };
  const kept = normalDates.filter((date) => !isDateHeld(date, holds)).length;
  return { normal, kept, share: kept / normal };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

// "Dec 20 - Jan 5" (adds the year when it differs from `today`'s).
export function formatHoldRange(hold: HoldWindow, today: string): string {
  const fmt = (date: string) => {
    const label = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    return date.slice(0, 4) === today.slice(0, 4) ? label : `${label}, ${date.slice(0, 4)}`;
  };
  return hold.startDate === hold.endDate ? fmt(hold.startDate) : `${fmt(hold.startDate)} - ${fmt(hold.endDate)}`;
}
