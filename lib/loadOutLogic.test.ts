import { describe, it, expect } from "vitest";
import { amountToLoad, estimateMaterial, ratePerSqft, usualEquipment } from "./loadOutLogic";

describe("estimateMaterial", () => {
  it("prefers the same service's history, then the customer's, then turf size", () => {
    expect(estimateMaterial({ sameServiceAmounts: [2, 3, 4], customerAmounts: [1], turfSqft: 1000, ratePerSqft: 0.002 })).toEqual({ quantity: 3, basis: "same_service" });
    expect(estimateMaterial({ sameServiceAmounts: [], customerAmounts: [1, 2], turfSqft: 1000, ratePerSqft: 0.002 })).toEqual({ quantity: 1.5, basis: "customer" });
    expect(estimateMaterial({ sameServiceAmounts: [], customerAmounts: [], turfSqft: 1000, ratePerSqft: 0.002 })).toEqual({ quantity: 2, basis: "turf_size" });
    expect(estimateMaterial({ sameServiceAmounts: [], customerAmounts: [], turfSqft: null, ratePerSqft: 0.002 })).toEqual({ quantity: 0, basis: "none" });
  });
});

describe("ratePerSqft", () => {
  it("needs a few samples", () => {
    expect(ratePerSqft([{ quantity: 2, sqft: 1000 }])).toBeNull();
    expect(Math.round((ratePerSqft([{ quantity: 2, sqft: 1000 }, { quantity: 4, sqft: 2000 }, { quantity: 3, sqft: 1500 }]) ?? 0) * 1e6)).toBe(2000);
  });
});

describe("usualEquipment", () => {
  it("keeps what's used on at least half the visits", () => {
    expect(usualEquipment([["Blower", "Power Broom"], ["Blower"], ["Blower", "Yellow Turf Vacuum"]])).toEqual(["Blower"]);
  });
});

describe("amountToLoad", () => {
  it("rounds up with a 10% margin", () => {
    expect(amountToLoad(3.4)).toBe(4);
    expect(amountToLoad(4)).toBe(5);
    expect(amountToLoad(0)).toBe(0);
  });
});
