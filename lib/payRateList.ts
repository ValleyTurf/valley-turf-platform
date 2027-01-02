// Everyone's pay rates for Materials & Costs: one line a person, with the
// rates they've had behind it. Pure, so it's tested.
export type PayRate = { id: string; name: string; unit_cost: number | string; start_date: string | null; end_date: string | null };

// Saved as "Labor - Finnley Gordon".
const personName = (name: string) => name.replace(/^Labor\s*[\u2014-]\s*/i, "").trim();

// The end date is the last day a rate covers.
export const currentRate = (rates: PayRate[], today: string): PayRate | null =>
  rates.find((rate) => (!rate.start_date || rate.start_date <= today) && (!rate.end_date || rate.end_date >= today)) ?? null;

// By name, newest rate first. Anyone with no rate now goes last.
export function groupRates(rates: PayRate[], today: string): { name: string; rates: PayRate[] }[] {
  const people = new Map<string, PayRate[]>();
  for (const rate of rates) {
    const name = personName(rate.name);
    people.set(name, [...(people.get(name) ?? []), rate]);
  }
  return Array.from(people, ([name, own]) => ({ name, rates: own.sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? "")) })).sort(
    (a, b) => Number(!currentRate(a.rates, today)) - Number(!currentRate(b.rates, today)) || a.name.localeCompare(b.name),
  );
}
