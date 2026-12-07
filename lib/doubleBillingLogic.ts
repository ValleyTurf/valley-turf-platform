// Pure check behind the double-billing guard (lib/doubleBilling.ts).
//
// While customers move from Jobber billing to native billing, someone can
// pay Jobber for a month (Patricia Bach, December 2026: paid in Jobber at
// the start of the month) and then also be charged natively for a visit in
// that same month. The rule: a Jobber invoice for this customer, issued in
// the same calendar month as the native invoice, with money already paid
// on it, means the native charge needs a person to confirm it first.

export type JobberInvoiceForCheck = {
  invoiceNumber: string | null;
  issueDate: string | null; // YYYY-MM-DD
  total: number;
  paidAmount: number;
};

export type JobberOverlap = {
  invoiceNumber: string | null;
  issueDate: string;
  paidAmount: number;
};

export function monthOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function findJobberOverlap(
  nativeIssueDate: string,
  jobberInvoices: JobberInvoiceForCheck[]
): JobberOverlap | null {
  const month = monthOf(nativeIssueDate);

  const matches = jobberInvoices
    .filter((row) => row.issueDate && monthOf(row.issueDate) === month && row.total > 0 && row.paidAmount > 0)
    .sort((a, b) => ((a.issueDate ?? "") < (b.issueDate ?? "") ? 1 : -1));

  const hit = matches[0];
  return hit ? { invoiceNumber: hit.invoiceNumber, issueDate: hit.issueDate as string, paidAmount: hit.paidAmount } : null;
}

export function describeOverlap(customerName: string | null, overlap: JobberOverlap): string {
  const who = customerName || "This customer";
  const [y, m, d] = overlap.issueDate.split("-").map(Number);
  const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );

  return `${who} already paid $${overlap.paidAmount.toFixed(2)} in Jobber on invoice ${
    overlap.invoiceNumber ? `#${overlap.invoiceNumber}` : "(no number)"
  } from ${when}, the same month as this invoice. Charging here may bill them twice.`;
}
