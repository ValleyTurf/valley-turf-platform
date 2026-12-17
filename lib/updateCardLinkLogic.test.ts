import { describe, it, expect } from "vitest";
import { updateCardMessage } from "./updateCardLinkLogic";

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
