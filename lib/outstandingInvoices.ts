// Invoices that are really still owed: the one list the Dashboard, Invoices,
// Command Center and Cash Flow Forecast all read, so their numbers agree.
//
// The outstanding_invoices view works out a balance from payments and
// ignores the invoice's own status, so it still lists ones that aren't
// owed: marked paid with no payment row (Tyson Lane), drafts that were
// never sent (Ryan Sawyer), voided duplicates (Gabrielle Tobeck). Each is
// checked against jobber_invoices.status. Invoices made in the CRM are
// already in the view through their mirror row (lib/payments.ts); adding
// the `invoices` table on top would count them twice.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { selectByIds } from "@/lib/selectByIds";
import { onlyOwed } from "@/lib/outstandingInvoicesLogic";

export type OutstandingInvoice = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  invoice_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  outstanding_balance: number | string;
};

export async function fetchOutstandingInvoices(): Promise<OutstandingInvoice[]> {
  const { data, error } = await fetchAllRows<OutstandingInvoice>((from, to) =>
    supabaseServer
      .from("outstanding_invoices")
      .select(
        "jobber_invoice_id, jobber_client_id, customer_name, invoice_number, issue_date, due_date, outstanding_balance"
      )
      .order("outstanding_balance", { ascending: false })
      .order("jobber_invoice_id")
      .range(from, to)
  );
  if (error) throw new Error(`Could not load unpaid invoices: ${error.message}`);
  if (data.length === 0) return [];

  const statuses = await selectByIds<{ jobber_invoice_id: string; status: string | null }>(
    "jobber_invoices",
    "jobber_invoice_id, status",
    "jobber_invoice_id",
    data.map((row) => row.jobber_invoice_id)
  );
  if (statuses.error) throw new Error(`Could not check unpaid invoices: ${statuses.error}`);

  return onlyOwed(data, statuses.rows);
}
