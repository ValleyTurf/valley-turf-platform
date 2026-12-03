import { describe, expect, it } from "vitest";
import { isBankMethod, methodLabel, methodNoun, methodPhrase, normalizeMethodType } from "./paymentMethodLabel";

describe("payment method wording", () => {
  it("treats anything but us_bank_account as a card", () => {
    expect(normalizeMethodType("us_bank_account")).toBe("us_bank_account");
    expect(normalizeMethodType("card")).toBe("card");
    expect(normalizeMethodType(null)).toBe("card");
    expect(isBankMethod(undefined)).toBe(false);
    expect(methodNoun("us_bank_account")).toBe("bank account");
  });

  it("builds phrases for notes and receipts", () => {
    expect(methodPhrase("card", "4242")).toBe("card ending in 4242");
    expect(methodPhrase("us_bank_account", "6789")).toBe("bank account ending in 6789");
    expect(methodPhrase("card", null)).toBe("card on file");
    expect(methodPhrase("us_bank_account", null)).toBe("bank account on file");
  });

  it("builds labels for screens", () => {
    expect(methodLabel("card", "visa", "4242")).toBe("Visa ending in 4242");
    expect(methodLabel("card", null, null)).toBe("Card");
    expect(methodLabel("us_bank_account", "Chase", "6789")).toBe("Chase bank account ending in 6789");
    expect(methodLabel("us_bank_account", null, "6789")).toBe("Bank account ending in 6789");
  });
});
