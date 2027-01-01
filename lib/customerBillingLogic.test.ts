import { describe, expect, it } from "vitest";
import { addEarlierRecords } from "@/lib/customerBillingLogic";
import type { EarlierRecord } from "@/lib/earlierRecords";
import type { MoneyLine } from "@/lib/moneyListLogic";

const line = (changes: Partial<MoneyLine>): MoneyLine => ({
  id: "i1",
  clientId: "c",
  name: "Pat Sample",
  number: "1328",
  work: "Monthly",
  sent: "2026-11-12",
  state: "paid",
  stateLabel: "Paid",
  owed: 0,
  due: null,
  invoiceTotal: 115,
  paidOn: "2026-11-12",
  paidWith: ["Card"],
  refunds: [],
  payments: 1,
  tip: 0,
  fee: 0,
  collected: 115,
  bank: [],
  onTheWay: false,
  ...changes,
});
const record = (changes: Partial<EarlierRecord>): EarlierRecord => ({
  id: "r1",
  number: "1328",
  title: "Monthly Maintenance Plan",
  status: "Paid",
  items: [{ name: "Plan", price: 115 }],
  total: 115,
  discount: 0,
  notes: null,
  turf_size: null,
  sent_on: "2026-11-12",
  closed_on: "2026-11-12",
  ...changes,
});

describe("addEarlierRecords", () => {
  it("puts an old invoice's items on its own line", () => {
    const lines = addEarlierRecords([line({})], [record({})], "c", "Pat Sample");
    expect(lines).toHaveLength(1);
    expect(lines[0].record?.items[0].name).toBe("Plan");
  });
  it("still shows an old invoice that isn't in the list, in date order", () => {
    const lines = addEarlierRecords(
      [line({}), line({ id: "i2", number: "INV-1", sent: "2024-01-01", paidOn: "2024-01-02" })],
      [record({}), record({ id: "r2", number: "12", sent_on: "2025-02-10", closed_on: "2025-02-10", total: 562.5 })],
      "c",
      "Pat Sample",
    );
    expect(lines.map((each) => each.number)).toEqual(["1328", "12", "INV-1"]);
    expect(lines[1]).toMatchObject({ collected: 562.5, paidOn: "2025-02-10", state: "paid" });
  });
  it("leaves new invoices alone", () => {
    expect(addEarlierRecords([line({ number: "INV-2026-0090" })], [], "c", "x")[0].record).toBeNull();
  });
});
