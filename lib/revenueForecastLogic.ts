// The next 12 months of revenue, for Revenue and Cash Flow (Ryan,
// 2027-01-01). It used to come from database views that had 2027 recurring
// work about $9,600 over what was on the schedule, and averaged one-off work
// with 2025, mostly before he bought the business. Pure, so it's tested;
// lib/revenueForecast.ts does the reading.
//
//  * Recurring: every visit on the schedule at its plan's price. Weekly and
//    every-2-weeks plans are one flat price a month, so they count once.
//  * One-off: what one-off jobs came to in the same month a year earlier,
//    or what's already booked if that's more.

export type ForecastJob = { clientId?: string | null; price: number; recurring: boolean; frequency: string | null; open: boolean };
export type ForecastVisit = { jobId: string; day: string; done: boolean; priceOverride: number | null };
export type RevenueMonth = { month: string; recurring: number; oneOff: number };
export type Forecast = {
  months: RevenueMonth[];
  // Recurring work still to do, on the day it's scheduled.
  recurringDays: RecurringDay[];
};
// `flatFor` is the customer, on plans billed one flat price a month.
export type RecurringDay = { day: string; amount: number; flatFor?: string };

export function monthsFrom(today: string, from: number, count: number): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, month - 1 + from + i, 1)).toISOString().slice(0, 7));
}

const FLAT_MONTHLY = new Set(["weekly", "biweekly"]);

export function buildRevenueForecast(today: string, jobs: Map<string, ForecastJob>, visits: ForecastVisit[]): Forecast {
  const recurring = new Map<string, number>();
  const oneOff = new Map<string, number>();
  const recurringDays: Forecast["recurringDays"] = [];
  const counted = new Set<string>();
  const add = (map: Map<string, number>, month: string, amount: number) => map.set(month, (map.get(month) ?? 0) + amount);

  for (const visit of [...visits].sort((a, b) => a.day.localeCompare(b.day))) {
    const job = jobs.get(visit.jobId);
    // A closed job's leftover visits won't happen.
    if (!job || (!visit.done && !job.open)) continue;
    const month = visit.day.slice(0, 7);
    // A one-off job's price covers all its visits.
    const once = !job.recurring ? visit.jobId : FLAT_MONTHLY.has(job.frequency ?? "") ? `${visit.jobId}:${month}` : null;
    if (once && counted.has(once)) continue;
    if (once) counted.add(once);

    const amount = visit.priceOverride ?? job.price;
    add(job.recurring ? recurring : oneOff, month, amount);
    if (job.recurring && !visit.done && visit.day >= today) {
      const flat = FLAT_MONTHLY.has(job.frequency ?? "") && job.clientId;
      recurringDays.push({ day: visit.day, amount, ...(flat ? { flatFor: job.clientId! } : {}) });
    }
  }

  const ahead = monthsFrom(today, 0, 12);
  const yearBefore = monthsFrom(today, -12, 12);
  return {
    months: ahead.map((month, i) => ({
      month,
      recurring: recurring.get(month) ?? 0,
      oneOff: Math.max(oneOff.get(yearBefore[i]) ?? 0, oneOff.get(month) ?? 0),
    })),
    recurringDays,
  };
}

// A flat monthly plan is invoiced at the start of the month, so once that
// invoice is out, this month's visits aren't more money on the way.
export function withoutInvoiced(days: RecurringDay[], month: string, invoiced: { clientId: string | null; total: number }[]): RecurringDay[] {
  return days.filter(
    (row) =>
      !(
        row.flatFor &&
        row.day.startsWith(month) &&
        invoiced.some((invoice) => invoice.clientId === row.flatFor && Math.abs(invoice.total - row.amount) < 0.01)
      ),
  );
}
