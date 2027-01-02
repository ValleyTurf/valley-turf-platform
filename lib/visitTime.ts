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

// A length read off a visit, or an hour when it can't be a real one (some old
// visits say 24 hours).
export const usualMinutes = (minutes: number): number => (minutes >= 10 && minutes <= 600 ? minutes : 60);

// "14:30" plus 45 is "15:15". Stops at the end of the day.
export function timePlus(time: string, minutes: number): string {
  const [hour, minute] = time.split(":").map(Number);
  const total = Math.min(hour * 60 + minute + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
