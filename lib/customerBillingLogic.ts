// Puts what was on each old invoice (jobber_records) onto its line in a
// customer's billing list. Pure, so it's tested.
import type { EarlierRecord } from "@/lib/earlierRecords";
import { sortMoneyLines, type MoneyLine } from "@/lib/moneyListLogic";

export type BillingLine = MoneyLine & { record: EarlierRecord | null };

export function addEarlierRecords(lines: MoneyLine[], records: EarlierRecord[], clientId: string, name: string): BillingLine[] {
  const byNumber = new Map(records.map((record) => [record.number.replace(/^#/, ""), record]));
  const used = new Set<string>();
  const known = lines.map((line): BillingLine => {
    const record = (line.number && byNumber.get(line.number.replace(/^#/, ""))) || null;
    if (record) used.add(record.id);
    return { ...line, record };
  });
  // An old invoice that never made it into the invoice list still shows.
  const missing = records
    .filter((record) => !used.has(record.id))
    .map((record): BillingLine => {
      const total = Number(record.total) || 0;
      const paid = /paid/i.test(record.status ?? "") && !/unpaid|not paid/i.test(record.status ?? "");
      return {
        id: record.id,
        clientId,
        name,
        number: record.number,
        work: record.title ?? "",
        sent: record.sent_on,
        state: paid ? "paid" : "other",
        stateLabel: record.status ?? "Unknown",
        owed: 0,
        due: null,
        invoiceTotal: total,
        paidOn: paid ? record.closed_on : null,
        paidWith: [],
        refunds: [],
        payments: 0,
        tip: 0,
        fee: 0,
        collected: paid ? total : 0,
        bank: [],
        onTheWay: false,
        record,
      };
    });
  if (!missing.length) return known;
  const all = new Map([...known, ...missing].map((line) => [line.id, line]));
  return sortMoneyLines([...all.values()], null, "desc").map((line) => all.get(line.id)!);
}
