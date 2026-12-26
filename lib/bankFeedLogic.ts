// Pending charges in the bank feed (Ryan, 2026-12-26: the Visa counted
// pending charges as posted, then showed both copies once they posted).
//
// When a charge posts, the bank sends a brand new transaction and removes
// the pending one. The new one usually says which pending one it replaces.
// The saved expense has to become the posted one, keeping the category
// someone chose, instead of a second expense being added next to it.
//
// Pure logic; lib/bankFeedStatus.ts and app/api/plaid/sync do the saving.

export type BankStatus = "posted" | "pending" | "gone";

export type StoredRow = {
  id: string;
  plaidId: string;
  accountId: string | null;
  amount: number;
  date: string;
  reviewed: boolean;
  name: string;
  status: BankStatus | null;
};

export type BankTransaction = {
  id: string;
  accountId: string;
  amount: number;
  date: string;
  pending: boolean;
  // The pending transaction this one replaces, when the bank says.
  replaces: string | null;
  name: string;
};

// A hold can take a while to post, longer over a holiday weekend.
const MAX_DAYS_TO_POST = 10;

const cents = (amount: number) => Math.round(amount * 100);

function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

function similarName(a: string, b: string): boolean {
  const first = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().split(/\s+/)[0] ?? "";
  return first(a).length > 2 && first(a) === first(b);
}

function looksLikeSameCharge(row: StoredRow, tx: BankTransaction): boolean {
  return (
    row.accountId === tx.accountId &&
    cents(row.amount) === cents(tx.amount) &&
    daysApart(row.date, tx.date) <= MAX_DAYS_TO_POST
  );
}

function closest(row: StoredRow, options: BankTransaction[]): BankTransaction | null {
  return (
    [...options].sort(
      (a, b) =>
        Number(similarName(row.name, b.name)) - Number(similarName(row.name, a.name)) ||
        daysApart(row.date, a.date) - daysApart(row.date, b.date)
    )[0] ?? null
  );
}

// New transactions that are really an expense already saved while it was
// pending: transaction id -> saved row. The bank's own link wins; without
// one, a removed charge for the same amount on the same account.
export function matchPosted(
  added: BankTransaction[],
  saved: StoredRow[],
  removedIds: Set<string>
): Map<string, StoredRow> {
  const byPlaidId = new Map(saved.map((row) => [row.plaidId, row]));
  const result = new Map<string, StoredRow>();
  const used = new Set<string>();

  for (const tx of added) {
    const row = tx.replaces ? byPlaidId.get(tx.replaces) : undefined;
    if (!row || used.has(row.id)) continue;
    result.set(tx.id, row);
    used.add(row.id);
  }

  const free = added.filter((tx) => !tx.pending && !tx.replaces);
  for (const row of saved) {
    if (used.has(row.id) || !removedIds.has(row.plaidId)) continue;
    const tx = closest(row, free.filter((t) => !result.has(t.id) && looksLikeSameCharge(row, t)));
    if (!tx) continue;
    result.set(tx.id, row);
    used.add(row.id);
  }
  return result;
}

export type StatusPlan = {
  statuses: { rowId: string; status: BankStatus }[];
  // This saved row is really that transaction. `extraRowId` is a second
  // copy to remove.
  become: { rowId: string; tx: BankTransaction; extraRowId: string | null }[];
  // A leftover copy of a charge that's already saved and reviewed.
  drop: string[];
};

// Lines saved rows up with everything the bank has right now. Fixes copies
// left behind before this existed. null = the bank's list looks incomplete,
// so nothing should be changed because of it.
export function planStatuses(rows: StoredRow[], bank: BankTransaction[]): StatusPlan | null {
  const bankById = new Map(bank.map((tx) => [tx.id, tx]));
  const rowByPlaidId = new Map(rows.map((row) => [row.plaidId, row]));
  const missing = rows.filter((row) => !bankById.has(row.plaidId));
  if (missing.length > 5 && missing.length > rows.length / 4) return null;

  const plan: StatusPlan = { statuses: [], become: [], drop: [] };
  const claimed = new Set<string>();
  const extra = new Set<string>();

  for (const row of missing) {
    const tx = closest(row, bank.filter((t) => !claimed.has(t.id) && looksLikeSameCharge(row, t)));
    if (!tx) {
      if (row.status !== "gone") plan.statuses.push({ rowId: row.id, status: "gone" });
      continue;
    }
    claimed.add(tx.id);
    const copy = rowByPlaidId.get(tx.id) ?? null;
    if (copy && (copy.reviewed || !row.reviewed)) {
      plan.drop.push(row.id);
    } else {
      plan.become.push({ rowId: row.id, tx, extraRowId: copy?.id ?? null });
      if (copy) extra.add(copy.id);
    }
  }

  for (const row of rows) {
    const tx = bankById.get(row.plaidId);
    if (!tx || extra.has(row.id)) continue;
    const status: BankStatus = tx.pending ? "pending" : "posted";
    if (row.status !== status) plan.statuses.push({ rowId: row.id, status });
  }
  return plan;
}

// Which unfinished charges the bank's balance is leaving out. Banks differ
// (some count a pending charge right away), so instead of assuming, find
// the ones that add up exactly to the gap. `gap` is how much too far the
// unfinished charges have moved our balance, in the same direction as
// `amounts`. Returns their positions; null = they don't explain it.
const MOST_TO_TRY = 14;

export function explainGap(gap: number, amounts: number[]): number[] | null {
  const target = cents(gap);
  if (target === 0) return [];
  const values = amounts.map(cents);
  const everything = values.map((_, i) => i);
  if (values.reduce((t, v) => t + v, 0) === target) return everything;
  if (values.length > MOST_TO_TRY) return null;

  let best: number[] | null = null;
  for (let mask = 1; mask < 1 << values.length; mask++) {
    let sum = 0;
    const picked: number[] = [];
    for (const i of everything) {
      if (mask & (1 << i)) {
        sum += values[i];
        picked.push(i);
      }
    }
    if (sum === target && (!best || picked.length < best.length)) best = picked;
  }
  return best;
}
