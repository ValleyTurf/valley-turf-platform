// Pay periods, always in Phoenix-local calendar days. Two weeks at a time,
// Sunday to Saturday, starting Sunday, December 20, 2026: that's when
// payroll moved to Gusto (Ryan, 2027-01-01). Before that they were the
// 1st-15th and the 16th-end of the month, and December 16-19 is a short
// period of its own to get from one to the other.
//
// Kept dependency-free (no supabase-server import) so it's
// unit-testable on its own, same reasoning as lib/shiftHours.ts.
import { toPhoenixDateString } from "./phoenixDate";

export type PayPeriod = {
  /** Phoenix-local calendar date, YYYY-MM-DD, inclusive. */
  startDate: string;
  /** Phoenix-local calendar date, YYYY-MM-DD, inclusive. */
  endDate: string;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseDateKey(key: string): { year: number; month: number; day: number } {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

// month is 1-indexed; day 0 of "next month" is the last day of this one.
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getPhoenixTodayKey(): string {
  return toPhoenixDateString(new Date().toISOString()) ?? dateKey(1970, 1, 1);
}

const FIRST_SUNDAY = "2026-12-20";
const SHORT_PERIOD: PayPeriod = { startDate: "2026-12-16", endDate: "2026-12-19" };
const DAY_MS = 86_400_000;

function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

// The period a given Phoenix-local calendar date (YYYY-MM-DD) falls in.
export function getPayPeriodForDate(dateKeyStr: string): PayPeriod {
  if (dateKeyStr >= FIRST_SUNDAY) {
    const fortnights = Math.floor((Date.parse(dateKeyStr) - Date.parse(FIRST_SUNDAY)) / (14 * DAY_MS));
    const startDate = addDays(FIRST_SUNDAY, fortnights * 14);
    return { startDate, endDate: addDays(startDate, 13) };
  }
  if (dateKeyStr >= SHORT_PERIOD.startDate) return { ...SHORT_PERIOD };

  const { year, month, day } = parseDateKey(dateKeyStr);

  if (day <= 15) {
    return { startDate: dateKey(year, month, 1), endDate: dateKey(year, month, 15) };
  }

  return {
    startDate: dateKey(year, month, 16),
    endDate: dateKey(year, month, daysInMonth(year, month)),
  };
}

export function getCurrentPayPeriod(): PayPeriod {
  return getPayPeriodForDate(getPhoenixTodayKey());
}

export function getPreviousPayPeriod(period: PayPeriod): PayPeriod {
  return getPayPeriodForDate(addDays(period.startDate, -1));
}

export function getNextPayPeriod(period: PayPeriod): PayPeriod {
  return getPayPeriodForDate(addDays(period.endDate, 1));
}

// A period's first day is its key: the `?period=` on /timeclock and
// /crew-status. Anything else means the current period.
export function parsePayPeriodParam(value: string | undefined): PayPeriod {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))) {
    const period = getPayPeriodForDate(value);
    if (period.startDate === value) return period;
  }

  return getCurrentPayPeriod();
}

export function isSamePayPeriod(a: PayPeriod, b: PayPeriod): boolean {
  return a.startDate === b.startDate;
}

// "Jan 3–16, 2027", or "Dec 20–Jan 2, 2027" across two months.
export function formatPayPeriodLabel(period: PayPeriod): string {
  const start = parseDateKey(period.startDate);
  const end = parseDateKey(period.endDate);
  const monthName = ({ year, month }: { year: number; month: number }) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(new Date(Date.UTC(year, month - 1, 1)));

  return `${monthName(start)} ${start.day}–${start.month === end.month ? "" : `${monthName(end)} `}${end.day}, ${end.year}`;
}

// The calendar day (YYYY-MM-DD) immediately after a period's last day —
// the exclusive upper bound a `.lt("clocked_in_at", ...)` query (or the
// CSV export route's `end` param, which the same convention) needs.
export function payPeriodExclusiveEndDate(period: PayPeriod): string {
  const end = parseDateKey(period.endDate);
  const nextDay = new Date(Date.UTC(end.year, end.month - 1, end.day + 1));
  return dateKey(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate());
}

// Supabase range for a period's shift/tip queries — exclusive end,
// same `${dateStr}T00:00:00-07:00` convention already used on
// /timecards and the CSV export route (Phoenix is fixed UTC-7, no DST).
export function payPeriodQueryRange(period: PayPeriod): {
  queryStart: string;
  queryEnd: string;
} {
  return {
    queryStart: `${period.startDate}T00:00:00-07:00`,
    queryEnd: `${payPeriodExclusiveEndDate(period)}T00:00:00-07:00`,
  };
}

// The `count` periods immediately before `current`, most recent first —
// backs the "Previous Pay Periods" list on /timeclock and /timecards.
export function getPreviousPayPeriods(current: PayPeriod, count: number): PayPeriod[] {
  const periods: PayPeriod[] = [];
  let cursor = current;

  for (let i = 0; i < count; i++) {
    cursor = getPreviousPayPeriod(cursor);
    periods.push(cursor);
  }

  return periods;
}
