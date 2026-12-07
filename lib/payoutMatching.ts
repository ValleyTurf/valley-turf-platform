// Pure matching for Stripe and Jobber payouts on Match Deposits. A payout
// lands in the bank as one deposit for its net amount (payments minus
// fees), usually a day or two after Stripe/Jobber sends it.

export type PayoutSource = "stripe" | "jobber";

export type PayoutCandidate = {
  source: PayoutSource;
  payoutId: string;
  // Net dollars that reach the bank.
  amount: number;
  arrivalDate: string | null; // YYYY-MM-DD
  grossAmount: number | null;
  feeAmount: number | null;
};

export const PAYOUT_MATCH_WINDOW_DAYS = 5;

function dayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function suggestPayoutsForDeposit(
  deposit: { amount: number; date: string; text: string },
  payouts: PayoutCandidate[],
  usedPayoutIds: Set<string>,
  windowDays = PAYOUT_MATCH_WINDOW_DAYS
): PayoutCandidate[] {
  const depositCents = Math.round(deposit.amount * 100);
  const text = deposit.text.toLowerCase();
  const depositDay = dayNumber(deposit.date);

  return payouts
    .filter((payout) => !usedPayoutIds.has(payout.payoutId))
    .filter((payout) => Math.round(payout.amount * 100) === depositCents)
    .filter((payout) => payout.arrivalDate && Math.abs(dayNumber(payout.arrivalDate) - depositDay) <= windowDays)
    .map((payout) => ({
      payout,
      named: text.includes(payout.source) ? 0 : 1,
      distance: Math.abs(dayNumber(payout.arrivalDate as string) - depositDay),
    }))
    .sort((a, b) => a.named - b.named || a.distance - b.distance)
    .map((entry) => entry.payout);
}
