// Pure estimates for the daily load-out list (lib/loadOut.ts): how much of
// each material a stop will likely use, from that customer's own history
// first, then from turf size at the company-wide rate.

export type MaterialEstimate = {
  quantity: number;
  basis: "same_service" | "customer" | "turf_size" | "none";
};

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Uses up to the 6 most recent amounts (newest first) above zero.
const RECENT = 6;

export function estimateMaterial(input: {
  sameServiceAmounts: number[];
  customerAmounts: number[];
  turfSqft: number | null;
  ratePerSqft: number | null;
}): MaterialEstimate {
  const same = input.sameServiceAmounts.filter((q) => q > 0).slice(0, RECENT);
  if (same.length > 0) return { quantity: median(same), basis: "same_service" };

  const any = input.customerAmounts.filter((q) => q > 0).slice(0, RECENT);
  if (any.length > 0) return { quantity: median(any), basis: "customer" };

  if (input.turfSqft && input.turfSqft > 0 && input.ratePerSqft && input.ratePerSqft > 0) {
    return { quantity: input.turfSqft * input.ratePerSqft, basis: "turf_size" };
  }

  return { quantity: 0, basis: "none" };
}

// Company-wide amount per square foot from past visits where both the amount
// and the customer's turf size are known.
export function ratePerSqft(samples: Array<{ quantity: number; sqft: number }>): number | null {
  const usable = samples.filter((s) => s.quantity > 0 && s.sqft > 0);
  if (usable.length < 3) return null;
  const totalQuantity = usable.reduce((sum, s) => sum + s.quantity, 0);
  const totalSqft = usable.reduce((sum, s) => sum + s.sqft, 0);
  return totalQuantity / totalSqft;
}

// Equipment used on at least half of a customer's recent visits.
export function usualEquipment(recentVisitEquipment: string[][]): string[] {
  const visits = recentVisitEquipment.slice(0, RECENT);
  if (visits.length === 0) return [];
  const counts = new Map<string, number>();
  for (const list of visits) for (const name of new Set(list)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(counts.entries())
    .filter(([, count]) => count / visits.length >= 0.5)
    .map(([name]) => name)
    .sort();
}

// What to load: the estimate rounded up to whole units, with a little
// margin (10%) so one heavy stop doesn't leave the truck short.
export function amountToLoad(total: number): number {
  if (total <= 0) return 0;
  return Math.ceil(total * 1.1);
}

export function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
