// Double-billing guard while customers move off Jobber billing. See
// lib/doubleBillingLogic.ts for the rule.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { findJobberOverlap, type JobberOverlap } from "@/lib/doubleBillingLogic";

export async function checkJobberOverlap(
  jobberClientId: string,
  nativeIssueDate: string
): Promise<JobberOverlap | null> {
  const month = nativeIssueDate.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

  const { data: invoices, error } = await supabaseServer
    .from("jobber_invoices")
    .select("jobber_invoice_id, invoice_number, issue_date, total")
    .eq("jobber_client_id", jobberClientId)
    .not("jobber_invoice_id", "like", "native-%")
    .gte("issue_date", `${month}-01`)
    .lte("issue_date", monthEnd);

  // Never block billing because the check itself failed.
  if (error || !invoices || invoices.length === 0) return null;

  const ids = invoices.map((row) => row.jobber_invoice_id as string);

  const { data: payments } = await supabaseServer
    .from("jobber_payments")
    .select("jobber_invoice_id, amount")
    .in("jobber_invoice_id", ids);

  const paidById = new Map<string, number>();
  for (const payment of payments ?? []) {
    const id = payment.jobber_invoice_id as string;
    paidById.set(id, (paidById.get(id) ?? 0) + Number(payment.amount ?? 0));
  }

  return findJobberOverlap(
    nativeIssueDate,
    invoices.map((row) => ({
      invoiceNumber: (row.invoice_number as string | null) ?? null,
      issueDate: (row.issue_date as string | null) ?? null,
      total: Number(row.total ?? 0),
      paidAmount: paidById.get(row.jobber_invoice_id as string) ?? 0,
    }))
  );
}
