import { describe, expect, it } from "vitest";
import { canBillMonthly, firstOfNextMonth, inWindow, monthlyStep, monthlyTitle } from "@/lib/monthlyInvoiceLogic";

describe("monthly invoices", () => {
  it("names the month and the community", () => {
    expect(monthlyTitle("Lehi Cove", "2027-02-01")).toBe("February 2027 Invoice - Lehi Cove");
    expect(monthlyTitle("Karen Contreras", "2027-02-01")).toBe("February 2027 Invoice");
  });
  it("is for plans with a visit every month", () => {
    expect(["weekly", "biweekly", "monthly"].every(canBillMonthly)).toBe(true);
    expect(canBillMonthly("quarterly") || canBillMonthly(null)).toBe(false);
  });
  it("catches up for a few days, then leaves it", () => {
    expect(inWindow("2027-02-01") && inWindow("2027-02-05")).toBe(true);
    expect(inWindow("2027-02-06")).toBe(false);
    expect(firstOfNextMonth("2027-12-31")).toBe("2028-01-01");
  });
  it("never bills a month someone already billed by hand", () => {
    expect(monthlyStep("send", 500, [{ id: "a", total: 500 }])).toEqual({ do: "skip", invoiceId: "a" });
  });
  it("waits for a person when there's another invoice that month", () => {
    expect(monthlyStep("send", 500, [{ id: "a", total: 550 }])).toEqual({ do: "make", send: false });
  });
  it("sends only when told to", () => {
    expect(monthlyStep("send", 500, [])).toEqual({ do: "make", send: true });
    expect(monthlyStep("hold", 500, [])).toEqual({ do: "make", send: false });
  });
});
