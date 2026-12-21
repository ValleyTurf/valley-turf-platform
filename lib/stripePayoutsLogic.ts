// Pure helpers for the Stripe payouts view (when card/bank payments will
// reach the bank). Amounts are in cents in, dollars out.

export type ClearingTxn = { amountCents: number; availableOn: number; status: string };

// Funds still clearing at Stripe, grouped by the day they become
// available (Stripe pays them out on that day with automatic payouts).
export function groupClearingByDay(
  txns: ClearingTxn[],
  toDay: (unixSeconds: number) => string
): { day: string; amount: number }[] {
  const byDay = new Map<string, number>();
  for (const t of txns) {
    if (t.status !== "pending") continue;
    const day = toDay(t.availableOn);
    byDay.set(day, (byDay.get(day) ?? 0) + t.amountCents);
  }
  return [...byDay.entries()]
    .map(([day, cents]) => ({ day, amount: Math.round(cents) / 100 }))
    .filter((row) => row.amount !== 0)
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function describeSchedule(
  interval: string | null | undefined,
  delayDays: number | null | undefined,
  weeklyAnchor?: string | null,
  monthlyAnchor?: number | null
): string {
  const delay = delayDays ? `, funds wait ${delayDays} day${delayDays === 1 ? "" : "s"}` : "";
  switch (interval) {
    case "daily":
      return `Automatic, daily${delay}`;
    case "weekly":
      return `Automatic, weekly${weeklyAnchor ? ` on ${weeklyAnchor[0].toUpperCase()}${weeklyAnchor.slice(1)}` : ""}${delay}`;
    case "monthly":
      return `Automatic, monthly${monthlyAnchor ? ` on day ${monthlyAnchor}` : ""}${delay}`;
    case "manual":
      return "Manual (you start each payout in Stripe)";
    default:
      return "Unknown";
  }
}
