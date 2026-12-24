import { describe, expect, it } from "vitest";
import {
  bookValue,
  customerBalances,
  defaultBooksYear,
  depreciationInYear,
  evenUp,
  explainEquity,
  ownerTotals,
  saleGain,
  sheetTotals,
  tipsCollected,
  transfersWithNoMatch,
  type Equipment,
} from "./yearEndLogic";

const truck: Equipment = { purchasedOn: "2026-01-01", cost: 10000, lifeYears: 5, soldOn: null, soldFor: null };

describe("sheetTotals", () => {
  it("equity is what's owned less what's owed", () => {
    expect(
      sheetTotals([
        { group: "cash", label: "Checking", amount: 1000.1 },
        { group: "receivable", label: "Invoices", amount: 200.2 },
        { group: "card", label: "Visa", amount: 300 },
        { group: "loan", label: "Loan", amount: 1500 },
      ])
    ).toEqual({ assets: 1200.3, liabilities: 1800, equity: -599.7 });
  });
});

describe("equipment", () => {
  it("loses an even slice each day and stops at zero", () => {
    expect(bookValue(truck, "2025-12-31")).toBe(0);
    expect(bookValue(truck, "2026-01-01")).toBe(10000);
    expect(Math.round(bookValue(truck, "2027-01-01") / 10)).toBe(800);
    expect(bookValue(truck, "2040-01-01")).toBe(0);
  });
  it("this year's wear plus what's left always equals where it started", () => {
    expect(Math.round((depreciationInYear(truck, 2026, "2026-12-31") + bookValue(truck, "2026-12-31")) * 100)).toBe(1000000);
    const second = depreciationInYear(truck, 2027, "2027-12-31");
    expect(Math.round((bookValue(truck, "2026-12-31") - second) * 100)).toBe(Math.round(bookValue(truck, "2027-12-31") * 100));
    expect(depreciationInYear(truck, 2025, "2025-12-31")).toBe(0);
  });
  it("drops off when sold and reports the gain", () => {
    const sold = { ...truck, soldOn: "2026-07-01", soldFor: 9500 };
    expect(bookValue(sold, "2026-12-31")).toBe(0);
    const wear = depreciationInYear(sold, 2026, "2026-12-31");
    // Cost - wear + gain is exactly the cash that came in.
    expect(Math.round((10000 - wear + saleGain(sold, 2026, "2026-12-31")) * 100)).toBe(950000);
    expect(saleGain(sold, 2027, "2027-12-31")).toBe(0);
  });
});

describe("explainEquity", () => {
  it("shows what the known reasons don't cover", () => {
    const result = explainEquity({
      opening: 5000,
      closing: 9000,
      steps: [
        { label: "Profit", amount: 8000 },
        { label: "Draws", amount: -3500 },
        { label: "Nothing", amount: 0 },
      ],
    });
    expect(result.steps.length).toBe(2);
    expect(result.expected).toBe(9500);
    expect(result.unexplained).toBe(-500);
  });
});

describe("owners", () => {
  const owners = [
    { id: "r", name: "Ryan", share: 0.5 },
    { id: "b", name: "Brittanie", share: 0.5 },
  ];
  it("splits draws and contributions and keeps the ones with no owner visible", () => {
    const result = ownerTotals(owners, [
      { ownerId: "r", type: "owner_draw", amount: 1000 },
      { ownerId: "b", type: "owner_draw", amount: 400 },
      { ownerId: null, type: "owner_draw", amount: 75 },
      { ownerId: "b", type: "owner_contribution", amount: -250 },
    ]);
    expect(result.owners.map((o) => [o.draws, o.contributions])).toEqual([
      [1000, 0],
      [400, 250],
    ]);
    expect(result.unassignedDraws).toBe(75);
    expect(evenUp(result.owners)).toEqual([{ id: "b", name: "Brittanie", due: 600 }]);
  });
  it("respects uneven shares", () => {
    expect(
      evenUp([
        { id: "a", name: "A", share: 0.75, draws: 750, contributions: 0 },
        { id: "b", name: "B", share: 0.25, draws: 250, contributions: 0 },
      ])
    ).toEqual([]);
  });
});

describe("transfersWithNoMatch", () => {
  it("pairs the two sides and leaves the odd ones", () => {
    const row = (id: string, date: string, amount: number) => ({ id, date, amount, text: id });
    const left = transfersWithNoMatch([
      row("card-in", "2026-12-16", -3702.16),
      row("card-out", "2026-12-16", 3702.16),
      row("cash", "2026-12-19", -335),
      row("dividend", "2026-10-31", -50.31),
      row("late", "2026-11-20", 335),
      row("a", "2026-12-01", 50),
      row("b", "2026-12-02", -50),
      row("c", "2026-12-03", 50),
    ]);
    expect(left.map((r) => r.id)).toEqual(["dividend", "late", "c", "cash"]);
  });
});

describe("customerBalances", () => {
  const pay = (invoiceId: string, date: string, amount: number, tip = 0, refunded = false) => ({
    invoiceId, date, amount, tip, refunded,
  });
  const inv = (id: string, issueDate: string, total: number, status = "sent") => ({ id, issueDate, total, status });

  it("tips never count toward what's owed, whichever system took the payment", () => {
    const invoices = [inv("native-1", "2026-12-01", 180), inv("jobber-2", "2026-12-01", 202.5)];
    expect(
      customerBalances(invoices, [pay("native-1", "2026-12-02", 216, 36), pay("jobber-2", "2026-12-02", 202.5, 20.25)], "2026-12-31")
    ).toEqual({ owed: 0, paidAhead: 0 });
    // A short payment with a tip still leaves the shortfall owed.
    expect(customerBalances(invoices.slice(0, 1), [pay("native-1", "2026-12-02", 116, 36)], "2026-12-31").owed).toBe(100);
  });
  it("looks at the date asked for, not today", () => {
    const invoices = [inv("a", "2025-12-20", 300, "paid"), inv("b", "2026-01-05", 100, "paid")];
    const payments = [pay("a", "2026-01-03", 300), pay("b", "2025-12-30", 100)];
    expect(customerBalances(invoices, payments, "2025-12-31")).toEqual({ owed: 300, paidAhead: 100 });
    expect(customerBalances(invoices, payments, "2026-12-31")).toEqual({ owed: 0, paidAhead: 0 });
  });
  it("trusts an invoice marked paid and ignores refunded payments", () => {
    expect(customerBalances([inv("a", "2026-05-01", 5, "PAID")], [], "2026-12-31").owed).toBe(0);
    expect(customerBalances([inv("a", "2026-05-01", 50)], [pay("a", "2026-05-02", 50, 0, true)], "2026-12-31").owed).toBe(50);
  });
  it("adds up tips for the year", () => {
    expect(tipsCollected([pay("a", "2026-01-01", 10, 2), pay("a", "2025-12-31", 10, 3), pay("a", "2026-12-31", 9, 1.5)], "2026-01-01", "2026-12-31")).toBe(3.5);
  });
});

describe("defaultBooksYear", () => {
  it("stays on last year through April, never before the first year", () => {
    expect(defaultBooksYear("2027-02-10", 2026)).toBe(2026);
    expect(defaultBooksYear("2027-05-01", 2026)).toBe(2027);
    expect(defaultBooksYear("2026-12-24", 2026)).toBe(2026);
    expect(defaultBooksYear("2026-02-01", 2026)).toBe(2026);
  });
});
