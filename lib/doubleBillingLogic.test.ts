import { describe, it, expect } from "vitest";
import { describeOverlap, findJobberOverlap } from "./doubleBillingLogic";

const row = (issueDate: string, total: number, paidAmount: number, invoiceNumber = "100") => ({
  invoiceNumber,
  issueDate,
  total,
  paidAmount,
});

describe("findJobberOverlap", () => {
  it("flags a paid Jobber invoice in the same month", () => {
    expect(findJobberOverlap("2026-12-15", [row("2026-12-01", 180, 180)])).toEqual({
      invoiceNumber: "100",
      issueDate: "2026-12-01",
      paidAmount: 180,
    });
  });
  it("ignores last month, unpaid and zero invoices", () => {
    expect(findJobberOverlap("2026-12-05", [row("2026-11-28", 180, 180)])).toBeNull();
    expect(findJobberOverlap("2026-12-05", [row("2026-12-01", 180, 0)])).toBeNull();
    expect(findJobberOverlap("2026-12-05", [row("2026-12-01", 0, 5)])).toBeNull();
  });
  it("picks the latest one in the month", () => {
    const hit = findJobberOverlap("2026-12-20", [row("2026-12-01", 100, 100, "1"), row("2026-12-10", 50, 50, "2")]);
    expect(hit?.invoiceNumber).toBe("2");
  });
});

describe("describeOverlap", () => {
  it("names the customer, amount and invoice", () => {
    const text = describeOverlap("Patricia Bach", { invoiceNumber: "5512", issueDate: "2026-12-01", paidAmount: 180 });
    expect(text).toBe(
      "Patricia Bach already paid $180.00 in Jobber on invoice #5512 from Dec 1, the same month as this invoice. Charging here may bill them twice."
    );
  });
});
