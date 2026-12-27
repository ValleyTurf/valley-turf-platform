// Visits with no time set are stored as starting at midnight in Phoenix
// (and ending 11:59 PM). Nobody cleans turf at midnight, so those say
// "Any time", and customers just get the date (2026-12-26: a New Year's
// Day visit was about to be texted as "Friday, Jan 1, 12:00 AM").
const PHOENIX_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

export const ANY_TIME = "Any time";

export function hasSetTime(startAt: string | null | undefined): boolean {
  const ms = startAt ? Date.parse(startAt) : NaN;
  if (Number.isNaN(ms)) return false;
  return Math.floor((ms - PHOENIX_OFFSET_MS) / 60_000) % (DAY_MS / 60_000) !== 0;
}

// The hour and minute part of a date format, left out when there's no time.
export function timeParts(startAt: string | null | undefined): Intl.DateTimeFormatOptions {
  return hasSetTime(startAt) ? { hour: "numeric", minute: "2-digit" } : {};
}
