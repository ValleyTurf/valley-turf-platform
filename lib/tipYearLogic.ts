// Year-end tip totals per person and month, and the tips nobody has been
// matched to yet. Pure (no database), built on the same attributeTips
// split payroll uses, so the year adds up to the paydays.
import {
  attributeTips,
  type TipOverrides,
  type TippedPayment,
  type TippedVisit,
  type VisitAssignment,
} from "@/lib/tipAttribution";

export type PersonTips = { userId: string; months: number[]; total: number };

const cents = (n: number) => Math.round(n * 100) / 100;

export function summarizeTipYear(
  year: number,
  payments: (TippedPayment & { jobber_payment_id: string })[],
  visits: TippedVisit[],
  assignments: VisitAssignment[],
  overrides: TipOverrides
): { people: PersonTips[]; monthTotals: number[]; total: number; unassignedIds: string[]; unassignedTotal: number } {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const byUser = attributeTips(payments, visits, assignments, start, end, overrides);

  const people = [...byUser.entries()]
    .map(([userId, days]) => {
      const months = Array.from({ length: 12 }, () => 0);
      for (const [day, tip] of days) {
        const m = Number(day.slice(5, 7)) - 1;
        months[m] = cents(months[m] + tip.amount);
      }
      return { userId, months, total: cents(months.reduce((a, b) => a + b, 0)) };
    })
    .sort((a, b) => b.total - a.total);

  const monthTotals = Array.from({ length: 12 }, () => 0);
  for (const p of payments) {
    if (!p.payment_date || p.payment_date < start || p.payment_date > end) continue;
    const m = Number(p.payment_date.slice(5, 7)) - 1;
    monthTotals[m] = cents(monthTotals[m] + p.tip_amount);
  }

  // One payment at a time, so "unassigned" can never disagree with the split.
  const unassigned = payments.filter(
    (p) => attributeTips([p], visits, assignments, start, end, overrides).size === 0
  );

  return {
    people,
    monthTotals,
    total: cents(monthTotals.reduce((a, b) => a + b, 0)),
    unassignedIds: unassigned.map((p) => p.jobber_payment_id),
    unassignedTotal: cents(unassigned.reduce((t, p) => t + p.tip_amount, 0)),
  };
}
