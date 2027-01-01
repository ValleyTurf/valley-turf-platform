// The dates the Crew page shows: a pay period (named by its first day) or a
// plain stretch of days. Pure, so it can be tested.
import { formatPayPeriodLabel, parsePayPeriodParam, type PayPeriod } from "@/lib/payPeriods";

export const CREW_RANGES = [
  { value: "last-7-days", label: "Last 7 Days" },
  { value: "this-month", label: "This Month" },
  { value: "last-month", label: "Last Month" },
  { value: "last-90-days", label: "Last 90 Days" },
] as const;

export type CrewRange = PayPeriod & { value: string; label: string; isPayPeriod: boolean };

const dayKey = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

export function parseCrewRange(value: string | undefined, today: string): CrewRange {
  const range = CREW_RANGES.find((option) => option.value === value);
  if (!range) {
    const period = parsePayPeriodParam(value);
    return { ...period, value: period.startDate, label: formatPayPeriodLabel(period), isPayPeriod: true };
  }

  const [year, month, day] = today.split("-").map(Number);
  const [startDate, endDate] = {
    "last-7-days": [dayKey(year, month, day - 6), today],
    "this-month": [dayKey(year, month, 1), today],
    "last-month": [dayKey(year, month - 1, 1), dayKey(year, month, 0)],
    "last-90-days": [dayKey(year, month, day - 89), today],
  }[range.value];
  return { startDate, endDate, value: range.value, label: range.label, isPayPeriod: false };
}

// Every day in the range, first to last.
export function daysIn({ startDate, endDate }: PayPeriod): string[] {
  const days: string[] = [];
  for (let time = Date.parse(startDate); time <= Date.parse(endDate); time += 86_400_000) days.push(new Date(time).toISOString().slice(0, 10));
  return days;
}
