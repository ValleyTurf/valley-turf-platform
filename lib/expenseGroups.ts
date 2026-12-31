// Groups a month of expenses for the Expenses page: by category, then by
// vendor inside one. Pure, so it's tested.
import { toNumber } from "@/lib/format";

type Expense = {
  vendor: string | null;
  description: string | null;
  notes: string | null;
  category: string;
  amount: number | string;
  status: string;
};

export type CategoryGroup<T> = { category: string; total: number; needsReview: number; rows: T[] };
export type VendorGroup<T> = { name: string; total: number; needsReview: number; rows: T[] };

function groupRows<T extends Expense>(rows: T[], keyOf: (row: T) => string): VendorGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row).toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map((group) => ({
    name: keyOf(group[0]),
    total: group.reduce((sum, row) => sum + toNumber(row.amount), 0),
    needsReview: group.filter((row) => row.status === "needs_review").length,
    rows: group,
  }));
}

// Biggest first.
export function groupByCategory<T extends Expense>(rows: T[]): CategoryGroup<T>[] {
  return groupRows(rows, (row) => row.category)
    .map(({ name, ...group }) => ({ category: name, ...group }))
    .sort((a, b) => b.total - a.total);
}

// Anything to review first, then biggest first.
export function groupByVendor<T extends Expense>(rows: T[]): VendorGroup<T>[] {
  return groupRows(rows, (row) => row.vendor?.trim() || row.description?.trim() || "Expense").sort(
    (a, b) => Number(b.needsReview > 0) - Number(a.needsReview > 0) || b.total - a.total
  );
}

export function matchesSearch(row: Expense, search: string): boolean {
  const words = search.trim().toLowerCase().replace(/[$,]/g, "");
  return [row.vendor, row.description, row.notes, toNumber(row.amount).toFixed(2)].some((text) =>
    (text ?? "").toLowerCase().includes(words)
  );
}
