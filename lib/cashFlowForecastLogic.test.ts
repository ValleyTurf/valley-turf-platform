import { describe, expect, it } from "vitest";
import {
  addDays,
  averageWeeklyCosts,
  buildCashFlowForecast,
  daysBetween,
  planInvoiceCollection,
  weekOfOffset,
} from "./cashFlowForecastLogic";

const TODAY = "2026-11-28";

describe("date helpers", () => {
  it("adds and diffs days across month ends", () => {
    expect(addDays("2026-11-28", 5)).toBe("2026-12-03");
    expect(daysBetween("2026-11-01", "2026-11-28")).toBe(27);
  });
  it("buckets day offsets into weeks", () => {
    expect([0, 1, 7, 8, 14, 15].map(weekOfOffset)).toEqual([0, 0, 0, 1, 1, 2]);
  });
});

describe("planInvoiceCollection", () => {
  const inv = (dueDate: string) => ({ amount: 100, dueDate, issueDate: null });

  it("expects not-yet-due invoices a couple of days after the due date", () => {
    expect(planInvoiceCollection(inv("2026-12-05"), TODAY)).toEqual({ atRisk: false, offset: 9, probability: 0.95 });
  });
  it("pushes past-due invoices out and discounts them", () => {
    expect(planInvoiceCollection(inv("2026-11-20"), TODAY)).toEqual({ atRisk: false, offset: 10, probability: 0.8 });
    expect(planInvoiceCollection(inv("2026-10-10"), TODAY)).toEqual({ atRisk: false, offset: 21, probability: 0.5 });
  });
  it("leaves out invoices more than 60 days past due", () => {
    expect(planInvoiceCollection(inv("2026-08-01"), TODAY)).toEqual({ atRisk: true });
  });
  it("falls back to 14 days after issue when there is no due date", () => {
    const plan = planInvoiceCollection({ amount: 50, dueDate: null, issueDate: "2026-11-20" }, TODAY);
    expect(plan).toEqual({ atRisk: false, offset: 8, probability: 0.95 });
  });
});

describe("buildCashFlowForecast", () => {
  it("rolls cash forward week by week", () => {
    const result = buildCashFlowForecast({
      today: TODAY,
      startingCash: 10_000,
      openInvoices: [{ amount: 1000, dueDate: "2026-12-05", issueDate: null }],
      months: [],
      recurringDays: [],
      weeklyCosts: 500,
    });

    expect(result.weeks).toHaveLength(9);
    // Invoice lands in week 2 (offset 9) at 95%.
    expect(result.weeks[0].conservativeEnd).toBe(9500);
    expect(result.weeks[1].invoicesIn).toBe(950);
    expect(result.weeks[1].conservativeEnd).toBe(9950);
    expect(result.weeks[8].conservativeEnd).toBe(10_000 + 950 - 9 * 500);
  });

  it("collects new billing only after the lag and adds one-offs to the expected line only", () => {
    const result = buildCashFlowForecast({
      today: "2026-12-01",
      startingCash: 0,
      openInvoices: [],
      months: [
        { month: "2026-12", oneOff: 620 },
        { month: "2027-01", oneOff: 620 },
        { month: "2027-02", oneOff: 0 },
      ],
      recurringDays: [
        { day: "2026-11-30", amount: 999 },
        { day: "2026-12-01", amount: 150 },
        { day: "2026-12-12", amount: 75 },
      ],
      weeklyCosts: 0,
      collectionLagDays: 10,
    });

    const first = result.weeks[0];
    // Billing on Dec 1 is collected Dec 11 (offset 10, week 2), so week 1 is empty.
    expect(first.recurringIn).toBe(0);
    expect(result.weeks.slice(0, 5).map((week) => week.recurringIn)).toEqual([0, 150, 75, 0, 0]);
    const last = result.weeks[8];
    expect(last.expectedEnd! > last.conservativeEnd!).toBe(true);
  });

  it("reports at-risk invoices separately and finds the low week", () => {
    const result = buildCashFlowForecast({
      today: TODAY,
      startingCash: 1000,
      openInvoices: [
        { amount: 400, dueDate: "2026-08-01", issueDate: null },
        { amount: 0, dueDate: "2026-12-01", issueDate: null },
      ],
      months: [],
      recurringDays: [],
      weeklyCosts: 300,
    });

    expect(result.atRiskInvoices).toBe(1);
    expect(result.atRiskAmount).toBe(400);
    expect(result.lowWeek?.index).toBe(8);
  });

  it("leaves cash lines empty when there is no starting balance", () => {
    const result = buildCashFlowForecast({
      today: TODAY, startingCash: null, openInvoices: [], months: [], recurringDays: [], weeklyCosts: 100,
    });
    expect(result.weeks[0].conservativeEnd).toBeNull();
    expect(result.lowWeek).toBeNull();
  });
});

describe("loan payments", () => {
  it("come out every week beside the business costs", () => {
    const { weeks } = buildCashFlowForecast({
      today: TODAY, startingCash: 1000, openInvoices: [], months: [], recurringDays: [], weeklyCosts: 100, weeklyLoan: 50,
    });
    expect(weeks[0]).toMatchObject({ costsOut: 100, loanOut: 50, expectedEnd: 850 });
  });
});

describe("averageWeeklyCosts", () => {
  const row = (amount: number, ledgerType: string | null = null, isLoanInterest = false) => ({ amount, ledgerType, isLoanInterest });
  it("counts a card purchase once, and takes refunds off", () => {
    expect(averageWeeklyCosts([row(700), row(-100), row(700, "internal_transfer"), row(-700, "internal_transfer")], 7)).toBe(600);
  });
  it("leaves the loan to its own column", () => {
    expect(averageWeeklyCosts([row(1300), row(2253.33, "loan_payment"), row(140, null, true)], 91)).toBe(100);
  });
});
