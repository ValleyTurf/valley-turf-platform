import { expect, it } from "vitest";
import { currentRate, groupRates, type PayRate } from "./payRateList";

const rate = (id: string, name: string, unit_cost: number, start_date: string | null, end_date: string | null): PayRate => ({
  id,
  name: `Labor - ${name}`,
  unit_cost,
  start_date,
  end_date,
});
const rates = [
  rate("1", "Zed", 15, null, "2026-10-01"),
  rate("2", "Zoe", 20, null, null),
  rate("3", "Finnley", 15.5, "2026-01-01", "2026-12-19"),
  rate("4", "Finnley", 17.5, "2026-12-20", null),
  rate("5", "Finnley", 18, "2027-03-01", null),
];

it("has one line a person, on the rate for today, whoever left last", () => {
  const people = groupRates(rates, "2027-01-02");
  expect(people.map((person) => [person.name, person.rates.map((one) => one.unit_cost)])).toEqual([
    ["Finnley", [18, 17.5, 15.5]],
    ["Zoe", [20]],
    ["Zed", [15]],
  ]);
  expect(people.map((person) => currentRate(person.rates, "2027-01-02")?.id ?? null)).toEqual(["4", "2", null]);
  // The last day of a rate still counts as that rate.
  expect(currentRate(people[0].rates, "2026-12-19")?.id).toBe("3");
});
