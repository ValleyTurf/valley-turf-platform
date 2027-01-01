import { describe, expect, it } from "vitest";
import { buildMoneyLines, matchesSearch, sortMoneyLines, workOn, type ListInvoice } from "./moneyListLogic";
import type { TransactionRow } from "./transactionFormatting";

const today = "2027-01-01";
const invoice = (id: string, more: Partial<ListInvoice> = {}): ListInvoice => ({
  jobber_invoice_id: id,
  jobber_client_id: "c1",
  invoice_number: `INV-${id}`,
  customer_name: "Jamie Sample",
  subject: "Jamie Sample \u2014 Full - Monthly",
  status: "paid",
  issue_date: "2026-12-20",
  due_date: "2026-12-20",
  total: 205,
  ...more,
});
const payment = (invoiceId: string | null, more: Partial<TransactionRow> = {}): TransactionRow => ({
  id: `p-${Math.random()}`,
  date: "2026-12-21",
  clientId: "c1",
  clientName: "Jamie Sample",
  type: "Payment",
  method: "Autopay, card",
  invoiceId,
  invoiceNumber: null,
  jobberWebUri: null,
  amount: 205,
  tip: 0,
  fee: 6.25,
  ...more,
});
const build = (invoices: ListInvoice[], payments: TransactionRow[], owed: [string, number][] = []) =>
  buildMoneyLines({ invoices, payments, owed: new Map(owed), today });

describe("buildMoneyLines", () => {
  it("puts a tip left later on the invoice's own line, and keeps how it was paid", () => {
    const [line, ...others] = build(
      [invoice("1")],
      [payment("1"), payment("1", { amount: 25, tip: 25, fee: 1.03, method: "Card", date: "2026-12-24" })],
    );
    expect(others).toHaveLength(0);
    expect(line).toMatchObject({
      state: "paid",
      paidWith: ["Autopay, card"],
      paidOn: "2026-12-21",
      tip: 25,
      fee: 7.28,
      collected: 230,
      payments: 2,
      work: "Full, Monthly",
    });
  });

  it("shows a refund on the line and nothing collected", () => {
    const [line] = build([invoice("1")], [payment("1"), payment("1", { type: "Refund", amount: -205, fee: 0, date: "2026-12-22" })]);
    expect(line).toMatchObject({ collected: 0, payments: 1, refunds: [{ day: "2026-12-22", amount: 205 }] });
  });

  it("tells overdue, unpaid, draft and written off apart", () => {
    const states = build(
      [
        invoice("1", { status: "sent" }),
        invoice("2", { status: "sent", due_date: "2027-01-05" }),
        invoice("3", { status: "draft" }),
        invoice("4", { status: "BAD_DEBT" }),
      ],
      [],
      [
        ["1", 205],
        ["2", 205],
      ],
    ).map((line) => line.stateLabel);
    expect(states).toEqual(["Overdue", "Unpaid", "Draft", "Bad Debt"]);
  });

  it("lists a payment that has no invoice", () => {
    expect(build([], [payment(null)])[0]).toMatchObject({ number: null, invoiceTotal: null, collected: 205, state: "paid" });
  });

  it("knows what's in the bank, on the way, or not Stripe's", () => {
    const landed = build([invoice("1")], [payment("1", { bank: { payoutId: "po_1", day: "2026-12-23" } })])[0];
    expect(landed.bank).toEqual([{ payoutId: "po_1", day: "2026-12-23" }]);
    expect(landed.onTheWay).toBe(false);
    expect(build([invoice("1")], [payment("1", { bank: null, date: "2026-12-31" })])[0].onTheWay).toBe(true);
    expect(build([invoice("1")], [payment("1", { bank: null, date: "2026-11-01" })])[0].onTheWay).toBe(false);
    expect(build([invoice("1")], [payment("1", { method: "Cash" })])[0].onTheWay).toBe(false);
  });
});

describe("sorting and searching", () => {
  const lines = build(
    [invoice("1"), invoice("2", { status: "sent" }), invoice("3", { total: 500 })],
    [payment("1"), payment("3", { date: "2026-12-29", amount: 500 })],
    [["2", 205]],
  );

  it("keeps what's owed on top, then the newest, until a column is picked", () => {
    expect(sortMoneyLines(lines, null, "desc").map((line) => line.id)).toEqual(["2", "3", "1"]);
    expect(sortMoneyLines(lines, "collected", "desc").map((line) => line.id)).toEqual(["3", "1", "2"]);
  });

  it("finds by customer, number or work", () => {
    expect(matchesSearch(lines[0], "#inv-1")).toBe(true);
    expect(matchesSearch(lines[0], "monthly")).toBe(true);
    expect(matchesSearch(lines[0], "casey")).toBe(false);
    expect(workOn("Semi-Annual Turf Cleaning", "Jamie")).toBe("Semi-Annual Turf Cleaning");
  });
});
