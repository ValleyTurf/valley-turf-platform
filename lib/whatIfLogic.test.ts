import { describe, it, expect } from "vitest";
import { hireTech, secondTruck, newService, WEEKS_PER_MONTH, type Baseline } from "./whatIfLogic";

const b: Baseline = {
  months: ["2026-09", "2026-10", "2026-11"],
  monthlyRevenue: 12000,
  monthlyNetProfit: 3000,
  monthlyVisits: 120,
  revenuePerVisit: 100,
  laborPerVisit: 25,
  fuelAndMaterialsPerVisit: 10,
  equipmentPerVisit: 2,
  processingPerVisit: 3,
  avgHoursPerVisit: 1,
  recurringRevenuePerCustomer: 80,
  cashInBank: 10000,
};

describe("hireTech", () => {
  it("adds visits and wages", () => {
    const r = hireTech(b, { hourlyWage: 20, hoursPerWeek: 30, payrollTaxPct: 10, extraVisitsPerWeek: 20 });
    const wages = 20 * 30 * WEEKS_PER_MONTH * 1.1;
    const visits = 20 * WEEKS_PER_MONTH;
    expect(Math.round(r.addedRevenue)).toBe(Math.round(visits * 100));
    expect(Math.round(r.monthlyProfitChange)).toBe(Math.round(visits * 100 - wages - visits * 15));
    // 660/week wages over $85 margin per visit
    expect(r.breakEvenVisitsPerWeek).toBe(7.8);
  });

  it("warns when the visits don't fit the hours", () => {
    expect(hireTech(b, { hourlyWage: 20, hoursPerWeek: 10, payrollTaxPct: 0, extraVisitsPerWeek: 20 }).notes.length).toBe(1);
  });
});

describe("secondTruck", () => {
  it("pays back the upfront cost", () => {
    const r = secondTruck(b, {
      upfrontCost: 5000,
      monthlyPayment: 600,
      insurancePerMonth: 150,
      maintenancePerMonth: 50,
      extraVisitsPerWeek: 15,
      includeLabor: true,
    });
    expect(r.monthlyProfitChange > 0).toBe(true);
    expect(r.paybackMonths).toBe(Math.ceil(5000 / r.monthlyProfitChange));
  });
});

describe("newService", () => {
  it("is price minus cost times jobs", () => {
    const r = newService(b, { pricePerJob: 150, materialsPerJob: 40, laborHoursPerJob: 1, laborCostPerHour: 25, jobsPerMonth: 10, startupCost: 0 });
    expect(r.monthlyProfitChange).toBe(850);
    expect(r.paybackMonths).toBeNull();
  });
});
