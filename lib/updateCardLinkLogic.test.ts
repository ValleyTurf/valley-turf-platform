import { describe, it, expect } from "vitest";
import { updateCardMessage, failedPaymentMessage, isTextingHour } from "./updateCardLinkLogic";

describe("updateCardMessage", () => {
  it("names the card and includes the link", () => {
    const m = updateCardMessage({
      firstName: "Darcy",
      methodLabel: "Visa ending in 1234",
      link: "https://go.example.com/autopay/abc",
      businessName: "Valley Turf Revival",
      businessPhone: "(480) 331-4596",
    });
    expect(m.text).toContain("Hi Darcy, the Visa ending in 1234 we have on file");
    expect(m.text).toContain("https://go.example.com/autopay/abc");
    expect(m.text).toContain("(480) 331-4596");
    expect(m.subject).toBe("Please update your payment method - Valley Turf Revival");
  });

  it("works without a card label or phone", () => {
    const m = updateCardMessage({
      firstName: "there",
      methodLabel: null,
      link: "L",
      businessName: "Biz",
      businessPhone: null,
    });
    expect(m.text).toContain("the payment method we have on file");
    expect(m.text).not.toContain("Questions?");
  });
});


describe("failedPaymentMessage", () => {
  it("describes a declined card with invoice and amount", () => {
    const m = failedPaymentMessage({
      firstName: "Darcy",
      kind: "card",
      methodLabel: "Visa ending in 1234",
      invoiceNumber: "INV-2026-0101",
      amount: 75,
      link: "L",
      businessName: "Valley Turf Revival",
      businessPhone: "(480) 331-4596",
    });
    expect(m.text).toContain("the autopay charge to your Visa ending in 1234 for invoice INV-2026-0101 ($75.00) didn't go through");
    expect(m.subject).toBe("Payment didn't go through - Valley Turf Revival");
  });

  it("describes a returned bank payment", () => {
    const m = failedPaymentMessage({
      firstName: "Sam",
      kind: "bank",
      methodLabel: null,
      invoiceNumber: "9",
      amount: 70.5,
      link: "L",
      businessName: "Biz",
      businessPhone: null,
    });
    expect(m.text).toContain("your bank returned the autopay payment from your bank account for invoice 9 ($70.50)");
  });
});

describe("isTextingHour", () => {
  it("allows 8am to 7:59pm", () => {
    expect(isTextingHour(7)).toBe(false);
    expect(isTextingHour(8)).toBe(true);
    expect(isTextingHour(19)).toBe(true);
    expect(isTextingHour(20)).toBe(false);
  });
});
