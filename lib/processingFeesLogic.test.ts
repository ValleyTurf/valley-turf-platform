import { describe, expect, it } from "vitest";
import { nativeInvoiceIds, sumFeesByInvoice } from "./processingFeesLogic";

const none = { jobberLinks: [], jobberExpenses: [], nativePayments: [], nativeExpenses: [] };

describe("nativeInvoiceIds", () => {
  it("keeps only native invoices and drops the prefix", () => {
    expect(nativeInvoiceIds(["native-abc", "Z2lkOi8v"])).toEqual(["abc"]);
  });
});

describe("sumFeesByInvoice", () => {
  it("finds the fee on a native (Stripe) invoice", () => {
    const fees = sumFeesByInvoice({
      ...none,
      nativePayments: [{ invoice_id: "abc", stripe_charge_id: "ch_1", fee_amount: 4.62 }],
      nativeExpenses: [{ stripe_charge_id: "ch_1", amount: "4.62" }],
    });
    expect(fees.get("native-abc")).toBe(4.62);
  });

  it("still finds the fee on a Jobber invoice", () => {
    const fees = sumFeesByInvoice({
      ...none,
      jobberLinks: [{ jobber_payment_record_id: "r1", jobber_invoice_id: "J1" }],
      jobberExpenses: [{ jobber_payment_record_id: "r1", amount: 3.46 }],
    });
    expect(fees.get("J1")).toBe(3.46);
  });

  it("uses a corrected expense over the fee saved on the payment", () => {
    const fees = sumFeesByInvoice({
      ...none,
      nativePayments: [{ invoice_id: "abc", stripe_charge_id: "ch_1", fee_amount: 4.62 }],
      nativeExpenses: [{ stripe_charge_id: "ch_1", amount: 5 }],
    });
    expect(fees.get("native-abc")).toBe(5);
  });

  it("falls back to the payment's fee when it has no charge id", () => {
    const fees = sumFeesByInvoice({
      ...none,
      nativePayments: [{ invoice_id: "abc", stripe_charge_id: null, fee_amount: "3.20" }],
    });
    expect(fees.get("native-abc")).toBe(3.2);
  });

  it("adds two payments on one invoice, and shows no fee for cash", () => {
    const fees = sumFeesByInvoice({
      ...none,
      nativePayments: [
        { invoice_id: "abc", stripe_charge_id: "ch_1", fee_amount: 6.25 },
        { invoice_id: "abc", stripe_charge_id: "ch_2", fee_amount: 1 },
        { invoice_id: "cash", stripe_charge_id: null, fee_amount: null },
      ],
    });
    expect(fees.get("native-abc")).toBe(7.25);
    expect(fees.has("native-cash")).toBe(false);
  });
});
