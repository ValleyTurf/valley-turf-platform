// What-if planner math (Ryan, 2026-12-20, top-10 list 14 #5). Pure so it
// can be tested and run in the browser as you change the numbers.

export const WEEKS_PER_MONTH = 52 / 12;

export type Baseline = {
  months: string[]; // the full months averaged, YYYY-MM
  monthlyRevenue: number;
  monthlyNetProfit: number;
  monthlyVisits: number;
  revenuePerVisit: number;
  // Direct costs per visit from job costing.
  laborPerVisit: number;
  fuelAndMaterialsPerVisit: number;
  equipmentPerVisit: number;
  processingPerVisit: number;
  avgHoursPerVisit: number | null; // from job timers
  recurringRevenuePerCustomer: number | null; // monthly
  cashInBank: number | null;
  invoicesMissingCosts?: number; // invoices in the window with no job costs logged
};

// Cost of a visit besides the crew's time (fuel, materials, equipment,
// card fees). A new hire's wage replaces the labor part.
export function nonLaborCostPerVisit(b: Baseline): number {
  return b.fuelAndMaterialsPerVisit + b.equipmentPerVisit + b.processingPerVisit;
}

export type Result = {
  addedRevenue: number;
  addedCosts: number;
  monthlyProfitChange: number;
  newMonthlyProfit: number;
  upfrontCash: number;
  paybackMonths: number | null; // null when it never pays back
  breakEvenVisitsPerWeek: number | null;
  notes: string[];
};

function finish(b: Baseline, addedRevenue: number, addedCosts: number, upfront: number, breakEven: number | null, notes: string[]): Result {
  const change = round2(addedRevenue - addedCosts);
  return {
    addedRevenue: round2(addedRevenue),
    addedCosts: round2(addedCosts),
    monthlyProfitChange: change,
    newMonthlyProfit: round2(b.monthlyNetProfit + change),
    upfrontCash: round2(upfront),
    paybackMonths: upfront > 0 ? (change > 0 ? Math.ceil(upfront / change) : null) : null,
    breakEvenVisitsPerWeek: breakEven == null ? null : Math.ceil(breakEven * 10) / 10,
    notes,
  };
}

export type HireInput = {
  hourlyWage: number;
  hoursPerWeek: number;
  payrollTaxPct: number; // employer taxes and workers' comp, as a % of wages
  extraVisitsPerWeek: number;
};

export function hireTech(b: Baseline, input: HireInput): Result {
  const wages = input.hourlyWage * input.hoursPerWeek * WEEKS_PER_MONTH * (1 + input.payrollTaxPct / 100);
  const visits = input.extraVisitsPerWeek * WEEKS_PER_MONTH;
  const perVisitMargin = b.revenuePerVisit - nonLaborCostPerVisit(b);
  const breakEven = perVisitMargin > 0 ? wages / WEEKS_PER_MONTH / perVisitMargin : null;
  const notes: string[] = [];
  if (b.avgHoursPerVisit && input.extraVisitsPerWeek * b.avgHoursPerVisit > input.hoursPerWeek) {
    notes.push("That many visits takes more hours than they'd work, at your average visit length.");
  }
  return finish(b, visits * b.revenuePerVisit, wages + visits * nonLaborCostPerVisit(b), 0, breakEven, notes);
}

export type TruckInput = {
  upfrontCost: number; // down payment or cash price
  monthlyPayment: number;
  insurancePerMonth: number;
  maintenancePerMonth: number;
  extraVisitsPerWeek: number;
  includeLabor: boolean; // count the crew's time for the extra visits at today's labor cost per visit
};

export function secondTruck(b: Baseline, input: TruckInput): Result {
  const fixed = input.monthlyPayment + input.insurancePerMonth + input.maintenancePerMonth;
  const visits = input.extraVisitsPerWeek * WEEKS_PER_MONTH;
  const perVisitCost = nonLaborCostPerVisit(b) + (input.includeLabor ? b.laborPerVisit : 0);
  const perVisitMargin = b.revenuePerVisit - perVisitCost;
  const breakEven = perVisitMargin > 0 ? fixed / WEEKS_PER_MONTH / perVisitMargin : null;
  const notes = input.includeLabor ? [] : ["Crew time for the extra visits isn't counted; add a hire too if someone new would drive it."];
  return finish(b, visits * b.revenuePerVisit, fixed + visits * perVisitCost, input.upfrontCost, breakEven, notes);
}

export type ServiceInput = {
  pricePerJob: number;
  materialsPerJob: number;
  laborHoursPerJob: number;
  laborCostPerHour: number;
  jobsPerMonth: number;
  startupCost: number; // equipment, training
};

export function newService(b: Baseline, input: ServiceInput): Result {
  const perJobCost = input.materialsPerJob + input.laborHoursPerJob * input.laborCostPerHour;
  const notes = perJobCost >= input.pricePerJob ? ["Each job costs more than it brings in."] : [];
  return finish(b, input.jobsPerMonth * input.pricePerJob, input.jobsPerMonth * perJobCost, input.startupCost, null, notes);
}

// Labor cost per hour implied by job costing (labor per visit / hours per visit).
export function laborCostPerHour(b: Baseline): number | null {
  if (!b.avgHoursPerVisit || b.avgHoursPerVisit <= 0) return null;
  return round2(b.laborPerVisit / b.avgHoursPerVisit);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
