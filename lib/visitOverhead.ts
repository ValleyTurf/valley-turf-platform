// Splits a customer's own overhead for a month across their visits in it.
// Overhead goes by each invoice's share of the month's revenue (migration
// 124). The visit side used to split it evenly per invoice, so a visit and
// its own invoice showed different profit, and a customer with four visits
// a month was charged four shares (Ryan, 2027-01-01). Pure, so it's tested.

// The named costs, scaled so they add up to this visit's share.
export function scaleLines<T extends { amount: number }>(lines: T[], total: number): T[] {
  const sum = lines.reduce((add, line) => add + line.amount, 0);
  return sum > 0 ? lines.map((line) => ({ ...line, amount: (line.amount * total) / sum })) : [];
}

export type MonthShare = {
  // null when nothing is invoiced in the month yet.
  overhead: number | null;
  // Visits done in it; a month still ahead counts as one.
  visits: number;
};

export function monthShares(
  invoices: { issueDate: string | null; overhead: number }[],
  doneDays: string[],
  months: string[],
): Map<string, MonthShare> {
  return new Map(
    months.map((month) => {
      const own = invoices.filter((invoice) => invoice.issueDate?.startsWith(month));
      return [
        month,
        {
          overhead: own.length ? own.reduce((sum, invoice) => sum + invoice.overhead, 0) : null,
          visits: Math.max(1, doneDays.filter((day) => day.startsWith(month)).length),
        },
      ];
    }),
  );
}
