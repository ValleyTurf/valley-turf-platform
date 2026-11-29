import { describe, expect, it } from "vitest";
import { flipForCard, isCreditCardAccount } from "./creditCardAccounts";

describe("isCreditCardAccount", () => {
  it("recognizes cards by Plaid subtype or name", () => {
    expect(isCreditCardAccount({ subtype: "credit card", name: "Business Visa" })).toBe(true);
    expect(isCreditCardAccount({ subtype: null, name: "Platinum Credit Card" })).toBe(true);
  });

  it("does not treat loans, lines of credit or checking as cards", () => {
    expect(isCreditCardAccount({ subtype: "line of credit", name: "Business line of credit" })).toBe(false);
    expect(isCreditCardAccount({ subtype: "loan", name: "Truck loan" })).toBe(false);
    expect(isCreditCardAccount({ subtype: "checking", name: "Business Checking" })).toBe(false);
  });
});

describe("flipForCard", () => {
  it("flips the sign both ways", () => {
    expect(flipForCard(-1481)).toBe(1481);
    expect(flipForCard(flipForCard(250.5))).toBe(250.5);
    expect(Object.is(flipForCard(0), 0)).toBe(true);
  });
});
