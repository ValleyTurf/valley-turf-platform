// Offering a recurring plan next to a one-time quote (Ryan, 2026-12-29).
// Pure; lib/quotePlans.ts reads and saves.
//
// Prices are typed on each quote, never taken from the price list on their
// own: they change with the location (Ryan, 2026-12-30). A blank price means
// that plan isn't offered. Full cleaning is one price whatever the
// frequency, and the customer picks the frequency.

// The keys are the job schedule's own (lib/nativeRecurrence.ts).
export const FULL_FREQUENCIES = [
  { key: "bimonthly", label: "every 2 months" },
  { key: "quarterly", label: "every 3 months" },
  { key: "triannual", label: "every 4 months" },
  { key: "semiannual", label: "twice a year" },
  { key: "annual", label: "once a year" },
] as const;

export type PlanPrices = { monthly: number | null; full: number | null };
export type PickedPlan = { key: string; label: string; price: number };

const ALREADY_A_PLAN = /month|quarter|weekly|annual|plan|recurring/i;

export function isOneTime(service: string | null): boolean {
  return !ALREADY_A_PLAN.test(service ?? "");
}

export function hasPlans(prices: PlanPrices): boolean {
  return prices.monthly !== null || prices.full !== null;
}

// "" and 0 both mean "don't offer it".
export function readPlanPrice(value: unknown): number | null {
  const price = Number(value ?? 0);
  return Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : null;
}

// What someone picked on their quote. null for "just this cleaning", or for
// anything the quote doesn't offer.
export function pickPlan(prices: PlanPrices, plan: unknown, often: unknown): PickedPlan | null {
  if (plan === "monthly" && prices.monthly !== null) {
    return { key: "monthly", label: "Monthly maintenance", price: prices.monthly };
  }
  const frequency = FULL_FREQUENCIES.find((f) => f.key === often);
  if (plan === "full" && prices.full !== null && frequency) {
    const key = `full_${frequency.key}`;
    return { key, label: planLabel(key), price: prices.full };
  }
  return null;
}

export function planLabel(key: string): string {
  const frequency = FULL_FREQUENCIES.find((f) => `full_${f.key}` === key);
  return frequency ? `Full cleaning ${frequency.label}` : "Monthly maintenance";
}
