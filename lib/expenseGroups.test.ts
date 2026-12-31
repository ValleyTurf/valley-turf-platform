import { describe, expect, it } from "vitest";
import { groupByCategory, groupByVendor, matchesSearch } from "@/lib/expenseGroups";

const row = (vendor: string | null, category: string, amount: number, status = "confirmed", description: string | null = null) => ({
  vendor,
  category,
  amount,
  status,
  description,
  notes: null,
});

const rows = [
  row("Stripe", "bank_fees", 4.65),
  row("stripe ", "bank_fees", 8.13),
  row("OxyTurf", "cost_of_service", 3485),
  row(null, "bank_fees", 1, "needs_review", "Home banking transfer"),
];

describe("groupByCategory", () => {
  it("adds up each category, biggest first", () => {
    expect(groupByCategory(rows).map((g) => [g.category, g.rows.length, Math.round(g.total * 100), g.needsReview])).toEqual([
      ["cost_of_service", 1, 348500, 0],
      ["bank_fees", 3, 1378, 1],
    ]);
  });
});

describe("groupByVendor", () => {
  it("puts one vendor on one line, with anything to review first", () => {
    const fees = groupByVendor(rows.filter((r) => r.category === "bank_fees"));
    expect(fees.map((g) => [g.name, g.rows.length])).toEqual([
      ["Home banking transfer", 1],
      ["Stripe", 2],
    ]);
  });
});

describe("matchesSearch", () => {
  it("finds a vendor or an amount", () => {
    expect(rows.filter((r) => matchesSearch(r, "STRIPE"))).toHaveLength(2);
    expect(rows.filter((r) => matchesSearch(r, "$3,485"))).toHaveLength(1);
    expect(rows.filter((r) => matchesSearch(r, "home"))).toHaveLength(1);
  });
});
