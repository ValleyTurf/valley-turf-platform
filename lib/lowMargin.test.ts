import { describe, expect, it } from "vitest";
import { isLowMargin, lowMarginCustomers } from "@/lib/lowMargin";

const job = (client_id: string | null, revenue: number, direct_cost: number, estimated_profit: number) => ({ client_id, client_name: `Customer ${client_id}`, revenue, direct_cost, estimated_profit });

describe("low margins", () => {
  it("is under 30%", () => {
    expect([29.9, 30, -5, null].map(isLowMargin)).toEqual([true, false, true, false]);
  });
  it("adds up each customer's jobs, lowest first, skipping jobs with no costs", () => {
    const low = lowMarginCustomers([job("a", 100, 80, 10), job("a", 100, 70, 20), job("b", 100, 105, -10), job("c", 100, 40, 55), job("a", 500, 0, 500), job(null, 100, 90, 5)]);
    expect(low.map((customer) => [customer.id, customer.margin])).toEqual([["b", -10], ["a", 15]]);
  });
});
