import { describe, expect, it } from "vitest";
import { summarizeMarkets } from "@/lib/marketSummary";

const inv = (id: string, market: string | null, total: number) => ({ customer: { id, name: `Customer ${id}`, market }, total });

describe("summarizeMarkets", () => {
  it("adds up each market, biggest first, with its customers", () => {
    const [first, second, ...rest] = summarizeMarkets(
      [inv("a", "85142", 100), inv("a", "85142", 200), inv("b", "85142-1234", 60), inv("c", "85050", 1000), inv("d", null, 9)],
      "zip"
    );
    expect(first).toMatchObject({ market: "85050", invoices: 1, revenue: 1000 });
    expect(second).toMatchObject({ market: "85142", invoices: 3, revenue: 360, averageTicket: 120 });
    expect(second.customers).toEqual([
      { id: "a", name: "Customer a", invoices: 2, revenue: 300 },
      { id: "b", name: "Customer b", invoices: 1, revenue: 60 },
    ]);
    expect(rest).toEqual([]);
  });
  it("treats a city as one however it's capitalized", () => {
    const cities = summarizeMarkets([inv("a", "Queen Creek", 100), inv("b", "QUEEN CREEK ", 50)], "city");
    expect(cities.map((c) => [c.market, c.customers.length])).toEqual([["Queen Creek", 2]]);
  });
});
