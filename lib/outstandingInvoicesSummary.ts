import "server-only";

import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";

// Total owed and how many invoices, for the AI Copilot and Command Center.
export type OutstandingInvoicesSummary = {
  totalOutstanding: number;
  invoiceCount: number;
};

export async function getOutstandingInvoicesSummary(): Promise<OutstandingInvoicesSummary> {
  const rows = await fetchOutstandingInvoices();

  return {
    totalOutstanding: rows.reduce((sum, row) => sum + Number(row.outstanding_balance ?? 0), 0),
    invoiceCount: rows.length,
  };
}
