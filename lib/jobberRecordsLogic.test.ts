import { describe, expect, it } from "vitest";
import { parseItems, toReferralSource } from "./jobberRecordsLogic";

describe("Jobber records", () => {
  it("splits line items, even with commas and brackets in the names", () => {
    expect(parseItems("Full Cleaning (750-1,000 sq ft), back yard (1, $1,325.00), Discount (1, -$25.00)")).toEqual([
      { name: "Full Cleaning (750-1,000 sq ft), back yard", price: 1325 },
      { name: "Discount", price: -25 },
    ]);
    expect(parseItems("")).toEqual([]);
  });

  it("maps where people heard of us, and leaves unclear ones blank", () => {
    expect(toReferralSource("Ig")).toBe("instagram");
    expect(toReferralSource("Form Submission/Website")).toBe("website");
    expect(toReferralSource("Text Message")).toBeNull();
    expect(toReferralSource("")).toBeNull();
  });
});
