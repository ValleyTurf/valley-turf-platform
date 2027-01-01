// The last 12 finished months, each next to the same month a year earlier,
// for the chart on Revenue. The month we're in is left out: half a month
// always looks down. So are months before our records start, which would
// make a year look better than it was.

export type MonthPair = { month: string; thisYear: number; lastYear: number };

const monthKey = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 7);

// First and last day the chart needs.
export function yearOverYearRange(today: string): { start: string; end: string } {
  const [year, month] = today.split("-").map(Number);
  return {
    start: `${monthKey(year - 2, month)}-01`,
    end: new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10),
  };
}

export function yearOverYear(invoices: { date: string | null; total: number }[], today: string): MonthPair[] {
  const [year, month] = today.split("-").map(Number);
  const totals = new Map<string, number>();
  for (const { date, total } of invoices) {
    if (date) totals.set(date.slice(0, 7), (totals.get(date.slice(0, 7)) ?? 0) + total);
  }
  const pairs = Array.from({ length: 12 }, (_, i) => {
    const key = monthKey(year - 1, month + i);
    return { month: key, thisYear: totals.get(key) ?? 0, lastYear: totals.get(monthKey(year - 2, month + i)) ?? 0 };
  });
  const firstRecord = pairs.findIndex((pair) => pair.lastYear > 0);
  return firstRecord < 0 ? [] : pairs.slice(firstRecord);
}
