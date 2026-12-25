const NOT_OWED = new Set(["paid", "draft", "void", "voided"]);

// Drops invoices whose own status says nothing is owed.
export function onlyOwed<T extends { jobber_invoice_id: string }>(
  rows: T[],
  statuses: { jobber_invoice_id: string; status: string | null }[]
): T[] {
  const notOwed = new Set(
    statuses.filter((s) => NOT_OWED.has((s.status ?? "").toLowerCase())).map((s) => s.jobber_invoice_id)
  );
  return rows.filter((row) => !notOwed.has(row.jobber_invoice_id));
}
