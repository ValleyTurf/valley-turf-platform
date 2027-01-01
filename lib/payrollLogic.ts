// The payroll file for one pay period: hours, overtime and tips per person.
// Gusto figures the taxes. Pure, unit-tested; PayrollBox.tsx reads the data.
import { rowsToCsv } from "@/lib/csv";
import type { PayPeriod } from "@/lib/payPeriods";
import { splitName } from "@/lib/personName";
import { minutesToDecimalHours } from "@/lib/shiftHours";

const DAY_MS = 86_400_000;
const WEEK_LIMIT = 40 * 60;

// `rate` is the hourly rate that day, when it isn't the person's current one.
export type WorkedShift = { day: string; minutes: number; rate?: number | null };
export type PayrollPerson = {
  id: string;
  name: string;
  regular: number;
  overtime: number;
  // More than one when a raise started partway through the period.
  rates: number[];
  tips: number;
  // Before taxes: regular and overtime pay, plus tips.
  total: number;
  // Who starts checked: anyone with something to pay, except the owners.
  include: boolean;
};

// The Sunday on or before a day.
export function weekStart(day: string): string {
  return new Date(Date.parse(day) - new Date(day).getUTCDay() * DAY_MS).toISOString().slice(0, 10);
}

// Overtime is anything over 40 hours in a Sunday-to-Saturday week. `shifts`
// has to reach back to the Sunday before the period, because hours from
// earlier that week count toward the 40 even though they were already paid.
export function splitOvertime(shifts: WorkedShift[], period: PayPeriod): { regular: number; overtime: number } {
  return splitByRate(shifts, period, () => null).get(null) ?? { regular: 0, overtime: 0 };
}

function splitByRate(
  shifts: WorkedShift[],
  period: PayPeriod,
  rateOf: (shift: WorkedShift) => number | null,
): Map<number | null, { regular: number; overtime: number }> {
  const soFar = new Map<string, number>();
  const byRate = new Map<number | null, { regular: number; overtime: number }>();
  for (const shift of [...shifts].sort((a, b) => a.day.localeCompare(b.day))) {
    const week = weekStart(shift.day);
    const before = soFar.get(week) ?? 0;
    soFar.set(week, before + shift.minutes);
    if (shift.day < period.startDate || shift.day > period.endDate) continue;
    const over = Math.max(0, before + shift.minutes - Math.max(before, WEEK_LIMIT));
    const at = byRate.get(rateOf(shift)) ?? { regular: 0, overtime: 0 };
    byRate.set(rateOf(shift), { regular: at.regular + shift.minutes - over, overtime: at.overtime + over });
  }
  return byRate;
}

const cents = (amount: number) => Math.round(amount * 100) / 100;

export function payrollPerson(
  person: { id: string; name: string; owner: boolean; rate: number | null },
  shifts: WorkedShift[],
  tips: number,
  period: PayPeriod,
): PayrollPerson {
  const minutes = splitOvertime(shifts, period);
  const regular = minutesToDecimalHours(minutes.regular);
  const overtime = minutesToDecimalHours(minutes.overtime);
  const worked = [...splitByRate(shifts, period, (shift) => (shift.rate === undefined ? person.rate : shift.rate))];
  const rates = worked.flatMap(([rate]) => (rate === null ? [] : [rate]));
  const wages = worked.reduce(
    (sum, [rate, at]) => sum + minutesToDecimalHours(at.regular) * (rate ?? 0) + minutesToDecimalHours(at.overtime) * (rate ?? 0) * 1.5,
    0
  );
  return {
    id: person.id,
    name: person.name,
    regular,
    overtime,
    rates: worked.length > 0 || person.rate === null ? rates : [person.rate],
    tips: cents(tips),
    total: cents(cents(wages) + cents(tips)),
    include: !person.owner && (regular > 0 || overtime > 0 || tips > 0),
  };
}

// Column names match Gusto's own import template.
export function payrollCsv(people: PayrollPerson[]): string {
  return rowsToCsv(
    people.map((person) => {
      const { firstName, lastName } = splitName(person.name);
      return {
        last_name: lastName ?? "",
        first_name: firstName,
        regular_hours: person.regular.toFixed(2),
        overtime_hours: person.overtime.toFixed(2),
        paycheck_tips: person.tips.toFixed(2),
      };
    }),
  );
}
