import { describe, expect, it } from "vitest";
import { isLeftOut } from "./moneyMessages";

const neither = () => false;
const both = () => true;
const pricesOnly = (key: string) => key === "show_prices";

describe("isLeftOut", () => {
  it("leaves out invoices, receipts and prices for someone who sees neither", () => {
    for (const text of [
      "Invoice 1204 is ready",
      "Thanks, your payment went through",
      "Your quote is ready to look at",
      "It would be $225 for both yards",
      "Autopay runs on the 4th",
      "I already paid that one",
    ]) {
      expect(isLeftOut(neither, null, text)).toBe(true);
      expect(isLeftOut(both, null, text)).toBe(false);
    }
  });

  it("keeps everything about the visit", () => {
    for (const text of [
      "We're on our way, about 20 minutes",
      "Gate code is 4471, two dogs in back",
      "See you Saturday the 9th at 8:00 AM",
      "Can you come around 1030 instead?",
      "Your visit is coming up Tuesday",
    ]) {
      expect(isLeftOut(neither, null, text)).toBe(false);
    }
  });

  it("goes by the subject too, and by which one is off", () => {
    expect(isLeftOut(neither, "Invoice 1204", "See attached.")).toBe(true);
    expect(isLeftOut(pricesOnly, null, "It would be $225")).toBe(false);
    expect(isLeftOut(pricesOnly, null, "Your invoice is ready")).toBe(true);
  });
});
