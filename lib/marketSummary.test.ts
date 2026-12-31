import { describe, expect, it } from "vitest";
import { cityName, summarizeCustomers, summarizeGroups, zipCode } from "@/lib/marketSummary";

const inv = (id: string, group: string | null, total: number) => ({ customer: { id, name: `Customer ${id}` }, group, total });

describe("summarizeGroups", () => {
  it("adds up each group, biggest first, with its customers", () => {
    const rows = [inv("a", "85142", 100), inv("a", "85142", 200), inv("b", "85142", 60), inv("c", "85050", 1000), inv("d", null, 9)];
    const [first, second, ...rest] = summarizeGroups(rows);
    expect(first).toMatchObject({ name: "85050", invoices: 1, revenue: 1000 });
    expect(second).toMatchObject({ name: "85142", invoices: 3, revenue: 360, averageTicket: 120 });
    expect(second.customers).toEqual([
      { id: "a", name: "Customer a", invoices: 2, revenue: 300 },
      { id: "b", name: "Customer b", invoices: 1, revenue: 60 },
    ]);
    expect(rest).toEqual([]);
    expect(summarizeCustomers(rows).map((c) => c.id)).toEqual(["c", "a", "b", "d"]);
  });
});

describe("place names", () => {
  it("treats a city as one however it's capitalized", () => {
    expect(cityName("QUEEN CREEK ")).toBe("Queen Creek");
    expect(cityName("san tan valley")).toBe("San Tan Valley");
    expect(cityName(" ")).toBeNull();
  });
  it("drops the last four of a ZIP", () => {
    expect(zipCode("85142-1234")).toBe("85142");
    expect(zipCode("85142")).toBe("85142");
    expect(zipCode(null)).toBeNull();
  });
});
