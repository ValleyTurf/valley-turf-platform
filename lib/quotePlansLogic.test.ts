import { describe, expect, it } from "vitest";
import { isOneTime, planOffers, rangeForSqft, turfRange } from "./quotePlansLogic";

const prices = [
  { serviceName: "Initial Full Cleaning", turfSizeRange: "<300", price: 225 },
  { serviceName: "Initial Full Cleaning", turfSizeRange: "300-500", price: 275 },
  { serviceName: "Monthly Maintenance", turfSizeRange: "300-500", price: 125 },
  { serviceName: "Monthly Maintenance", turfSizeRange: "<300", price: 115 },
  { serviceName: "One Time Extraction", turfSizeRange: "<300", price: 100 },
  { serviceName: "One Time Extraction", turfSizeRange: "300-500", price: 100 },
];
const nobody = { size: null, sqft: null };

describe("which size", () => {
  it("uses what's on the quote, then the customer", () => {
    expect(turfRange({ size: "300-500", service: null, price: null }, { size: "<300", sqft: null }, prices)).toBe("300-500");
    expect(turfRange({ size: "Not sure", service: null, price: null }, { size: null, sqft: 420 }, prices)).toBe("300-500");
  });

  it("works it out from the price only when one size fits", () => {
    expect(turfRange({ size: null, service: "Initial Full Cleaning", price: 275 }, nobody, prices)).toBe("300-500");
    expect(turfRange({ size: null, service: "One Time Extraction", price: 100 }, nobody, prices)).toBeNull();
    expect(turfRange({ size: null, service: "Initial Full Cleaning", price: 300 }, nobody, prices)).toBeNull();
  });

  it("reads square feet", () => {
    expect(rangeForSqft(250)).toBe("<300");
    expect(rangeForSqft(500)).toBe("300-500");
    expect(rangeForSqft(4000)).toBe(">3000");
    expect(rangeForSqft(0)).toBeNull();
  });
});

describe("what's offered", () => {
  it("only shows plans with a price", () => {
    expect(planOffers("300-500", prices)).toEqual([{ key: "monthly", label: "Monthly", price: 125 }]);
    expect(planOffers("500-750", prices)).toEqual([]);
    expect(planOffers(null, prices)).toEqual([]);
  });

  it("isn't for quotes that are already a plan", () => {
    expect(isOneTime("Initial Full Cleaning")).toBe(true);
    expect(isOneTime(null)).toBe(true);
    expect(isOneTime("Monthly Maintenance")).toBe(false);
    expect(isOneTime("Quarterly Cleaning")).toBe(false);
  });
});
