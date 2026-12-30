// Offering a recurring plan next to a one-time quote (Ryan, 2026-12-29).
// Pure; lib/quotePlans.ts reads and saves.
import { findPrice, TURF_SIZE_RANGES, type ServicePriceRow } from "@/lib/servicePricing";

export type PlanKey = "monthly" | "quarterly";

// `service` is the name on Quotes > Service Pricing. A plan only shows when
// it has a price there for that turf size.
export const PLANS: { key: PlanKey; label: string; service: string }[] = [
  { key: "monthly", label: "Monthly", service: "Monthly Maintenance" },
  { key: "quarterly", label: "Quarterly", service: "Quarterly Cleaning" },
];

export type PlanOffer = { key: PlanKey; label: string; price: number };

const ALREADY_A_PLAN = /month|quarter|weekly|annual|plan|recurring/i;

export function isOneTime(service: string | null): boolean {
  return !ALREADY_A_PLAN.test(service ?? "");
}

export function rangeForSqft(sqft: number | null): string | null {
  if (!sqft || sqft <= 0) return null;
  return (
    TURF_SIZE_RANGES.find((range) => {
      const [low, high] = range.split("-").map(Number);
      if (range.startsWith("<")) return sqft < Number(range.slice(1));
      if (range.startsWith(">")) return sqft > Number(range.slice(1));
      return sqft >= low && sqft <= high;
    }) ?? null
  );
}

// Most quotes don't have the size filled in, but the price gives it away
// when it matches exactly one size for that service.
export function turfRange(
  quote: { size: string | null; service: string | null; price: number | null },
  customer: { size: string | null; sqft: number | null },
  prices: ServicePriceRow[]
): string | null {
  for (const size of [quote.size, customer.size, rangeForSqft(customer.sqft)]) {
    if (size && TURF_SIZE_RANGES.includes(size)) return size;
  }
  const service = quote.service?.trim().toLowerCase();
  const matches = prices.filter((p) => p.serviceName.trim().toLowerCase() === service && p.price === quote.price);
  return matches.length === 1 ? matches[0].turfSizeRange : null;
}

export function planOffers(range: string | null, prices: ServicePriceRow[]): PlanOffer[] {
  if (!range) return [];
  return PLANS.flatMap(({ key, label, service }) => {
    const price = findPrice(prices, service, range);
    return price && price > 0 ? [{ key, label, price }] : [];
  });
}

export function planLabel(key: string | null): string | null {
  return PLANS.find((p) => p.key === key)?.label ?? null;
}
