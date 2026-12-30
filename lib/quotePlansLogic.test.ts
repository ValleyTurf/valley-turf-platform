import { describe, expect, it } from "vitest";
import { hasPlans, isOneTime, pickPlan, planLabel, readPlanPrice } from "./quotePlansLogic";

const both = { monthly: 125, full: 225 };

describe("pickPlan", () => {
  it("takes the plan at the price on the quote", () => {
    expect(pickPlan(both, "monthly", "quarterly")).toEqual({ key: "monthly", label: "Monthly maintenance", price: 125 });
    expect(pickPlan(both, "full", "triannual")).toEqual({
      key: "full_triannual",
      label: "Full cleaning every 4 months",
      price: 225,
    });
  });

  it("never gives a plan that isn't offered", () => {
    expect(pickPlan(both, "", "quarterly")).toBeNull();
    expect(pickPlan({ monthly: null, full: 225 }, "monthly", null)).toBeNull();
    expect(pickPlan({ monthly: 125, full: null }, "full", "quarterly")).toBeNull();
    expect(pickPlan(both, "full", "hourly")).toBeNull();
  });
});

describe("prices", () => {
  it("treats blank and zero as not offered", () => {
    expect(readPlanPrice("")).toBeNull();
    expect(readPlanPrice(null)).toBeNull();
    expect(readPlanPrice("0")).toBeNull();
    expect(readPlanPrice("-5")).toBeNull();
    expect(readPlanPrice("abc")).toBeNull();
    expect(readPlanPrice("189.50")).toBe(189.5);
    expect(hasPlans({ monthly: null, full: null })).toBe(false);
  });
});

it("names a saved plan", () => {
  expect(planLabel("monthly")).toBe("Monthly maintenance");
  expect(planLabel("full_annual")).toBe("Full cleaning once a year");
});

it("isn't for quotes that are already a plan", () => {
  expect(isOneTime("Initial Full Cleaning")).toBe(true);
  expect(isOneTime(null)).toBe(true);
  expect(isOneTime("Monthly Maintenance")).toBe(false);
});
