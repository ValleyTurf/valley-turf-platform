// Pure math for Year-End Books (balance sheet, equipment, draws by owner).
// The loader is lib/yearEnd.ts. No database here.

export type SheetGroup =
  | "cash"
  | "receivable"
  | "equipment"
  | "other_asset"
  | "card"
  | "loan"
  | "other_liability";

export const ASSET_GROUPS: SheetGroup[] = ["cash", "receivable", "equipment", "other_asset"];
export const LIABILITY_GROUPS: SheetGroup[] = ["card", "loan", "other_liability"];

export const GROUP_LABEL: Record<SheetGroup, string> = {
  cash: "Cash and bank",
  receivable: "Customers owe us",
  equipment: "Equipment and vehicles",
  other_asset: "Other things we own",
  card: "Credit cards",
  loan: "Loans",
  other_liability: "Other money we owe",
};

export type SheetLine = { group: SheetGroup; label: string; amount: number };

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100 + 0;
}

export function sheetTotals(lines: SheetLine[]): { assets: number; liabilities: number; equity: number } {
  const sum = (groups: SheetGroup[]) =>
    round2(lines.filter((l) => groups.includes(l.group)).reduce((t, l) => t + l.amount, 0));
  const assets = sum(ASSET_GROUPS);
  const liabilities = sum(LIABILITY_GROUPS);
  return { assets, liabilities, equity: round2(assets - liabilities) };
}

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function addDays(iso: string, days: number): string {
  return new Date(time(iso) + days * DAY).toISOString().slice(0, 10);
}

export type Equipment = {
  purchasedOn: string;
  cost: number;
  lifeYears: number;
  soldOn: string | null;
  soldFor: number | null;
};

// What it's still worth on the books: the cost, less an even slice for
// every day owned. Nothing before it was bought or once it's sold.
export function bookValue(item: Equipment, asOf: string): number {
  if (asOf < item.purchasedOn || (item.soldOn !== null && asOf >= item.soldOn)) return 0;
  return valueIgnoringSale(item, asOf);
}

function valueIgnoringSale(item: Equipment, asOf: string): number {
  const used = (time(asOf) - time(item.purchasedOn)) / DAY / (item.lifeYears * 365.25);
  return round2(item.cost * Math.max(0, 1 - Math.max(0, used)));
}

// This year's wear, through `asOf` (or the day it was sold).
export function depreciationInYear(item: Equipment, year: number, asOf: string): number {
  const end = item.soldOn && item.soldOn < asOf ? item.soldOn : asOf;
  const start = `${year - 1}-12-31`;
  if (end < item.purchasedOn || end <= start) return 0;
  const from = item.purchasedOn > start ? item.cost : valueIgnoringSale(item, start);
  return round2(from - valueIgnoringSale(item, end));
}

// Sold for more (or less) than it was worth on the books that day.
export function saleGain(item: Equipment, year: number, asOf: string): number {
  if (!item.soldOn || item.soldOn > asOf || !item.soldOn.startsWith(String(year))) return 0;
  return round2((item.soldFor ?? 0) - valueIgnoringSale(item, item.soldOn));
}

export type EquityStep = { label: string; amount: number };

// Walks from the owners' stake on January 1 to today's. Whatever the known
// reasons don't cover comes back as `unexplained` rather than being hidden.
export function explainEquity(input: {
  opening: number;
  closing: number;
  steps: EquityStep[];
}): { steps: EquityStep[]; expected: number; unexplained: number } {
  const steps = input.steps.map((s) => ({ ...s, amount: round2(s.amount) })).filter((s) => s.amount !== 0);
  const expected = round2(input.opening + steps.reduce((t, s) => t + s.amount, 0));
  return { steps, expected, unexplained: round2(input.closing - expected) };
}

export type OwnerRow = { id: string; name: string; share: number };
export type OwnerMoney = { ownerId: string | null; type: "owner_draw" | "owner_contribution"; amount: number };

export type OwnerTotal = OwnerRow & { draws: number; contributions: number };

// `amount` is in the ledger's sign: money out is positive, money in is
// negative. Draws and contributions both come back as positive numbers.
export function ownerTotals(
  owners: OwnerRow[],
  entries: OwnerMoney[]
): { owners: OwnerTotal[]; unassignedDraws: number; unassignedContributions: number } {
  const total = (ownerId: string | null, type: OwnerMoney["type"]) => {
    const sum = entries.filter((e) => e.ownerId === ownerId && e.type === type).reduce((t, e) => t + e.amount, 0);
    return round2(type === "owner_draw" ? sum : -sum);
  };
  return {
    owners: owners.map((o) => ({
      ...o,
      draws: total(o.id, "owner_draw"),
      contributions: total(o.id, "owner_contribution"),
    })),
    unassignedDraws: total(null, "owner_draw"),
    unassignedContributions: total(null, "owner_contribution"),
  };
}

// How much more each owner is due so draws match ownership, going by
// whoever has taken the most for their share. S corp payouts are meant to
// follow ownership.
export function evenUp(owners: OwnerTotal[]): { id: string; name: string; due: number }[] {
  const perShare = Math.max(0, ...owners.map((o) => o.draws / o.share));
  return owners
    .map((o) => ({ id: o.id, name: o.name, due: round2(perShare * o.share - o.draws) }))
    .filter((o) => o.due > 0.5);
}

export type TransferRow = { id: string; date: string; amount: number; text: string };

// A transfer between your own accounts shows up twice: out of one, into
// the other. These are the ones with no other side within a few days, so
// they're probably something else (a cash deposit, interest, a customer).
export function transfersWithNoMatch(rows: TransferRow[], days = 5): TransferRow[] {
  const left = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const used = new Set<string>();
  for (const row of left) {
    if (used.has(row.id)) continue;
    const pair = left
      .filter(
        (o) =>
          o.id !== row.id &&
          !used.has(o.id) &&
          Math.abs(o.amount + row.amount) < 0.005 &&
          Math.abs(time(o.date) - time(row.date)) <= days * DAY
      )
      .sort((a, b) => Math.abs(time(a.date) - time(row.date)) - Math.abs(time(b.date) - time(row.date)))[0];
    if (pair) {
      used.add(row.id);
      used.add(pair.id);
    }
  }
  return left.filter((r) => !used.has(r.id));
}

export type SheetInvoice = { id: string; issueDate: string | null; total: number; status: string | null };
export type SheetPayment = {
  invoiceId: string;
  date: string | null;
  amount: number;
  tip: number;
  refunded: boolean;
};

// Payments taken in the CRM have the tip inside `amount`. Payments that
// came through Jobber have it on top.
function towardInvoice(p: SheetPayment): number {
  return p.invoiceId.startsWith("native-") ? p.amount - p.tip : p.amount;
}

// What customers owed on a given day, and what they had already paid
// toward invoices dated later.
export function customerBalances(
  invoices: SheetInvoice[],
  payments: SheetPayment[],
  asOf: string
): { owed: number; paidAhead: number } {
  const before = new Map<string, number>();
  const after = new Map<string, number>();
  for (const p of payments) {
    if (p.refunded || !p.date) continue;
    const side = p.date <= asOf ? before : after;
    side.set(p.invoiceId, (side.get(p.invoiceId) ?? 0) + towardInvoice(p));
  }

  let owed = 0;
  let paidAhead = 0;
  for (const invoice of invoices) {
    if (!invoice.issueDate) continue;
    const paid = before.get(invoice.id) ?? 0;
    if (invoice.issueDate > asOf) {
      paidAhead += Math.max(0, paid);
      continue;
    }
    let due = Math.min(invoice.total, Math.max(0, invoice.total - paid));
    // Marked paid with no payment on file: only what came in later was
    // still owed that day.
    if ((invoice.status ?? "").toLowerCase() === "paid") {
      due = Math.min(due, Math.max(0, after.get(invoice.id) ?? 0));
    }
    owed += due;
  }
  return { owed: round2(owed), paidAhead: round2(paidAhead) };
}

export function tipsCollected(payments: SheetPayment[], start: string, end: string): number {
  return round2(
    payments
      .filter((p) => !p.refunded && p.date !== null && p.date >= start && p.date <= end)
      .reduce((t, p) => t + p.tip, 0)
  );
}

// January through April people are still finishing last year.
export function defaultBooksYear(today: string, firstYear: number): number {
  const year = Number(today.slice(0, 4));
  return Math.max(firstYear, Number(today.slice(5, 7)) <= 4 ? year - 1 : year);
}
