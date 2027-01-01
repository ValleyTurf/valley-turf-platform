// Reads one customer's invoices with the payments on them, for Jobs &
// Billing on the customer page. Same lines as Invoices & Payments.
import "server-only";
import { addEarlierRecords, type BillingLine } from "@/lib/customerBillingLogic";
import { loadEarlierRecords } from "@/lib/earlierRecords";
import { buildMoneyLines, sortMoneyLines } from "@/lib/moneyListLogic";
import { getTransactions } from "@/lib/transactions";
import type { InvoiceRow } from "@/lib/visitDetail";

export async function loadCustomerBilling(params: {
  clientId: string;
  name: string;
  invoices: InvoiceRow[];
  owed: Map<string, number>;
  // Payments that didn't go through: not money in.
  failed: Set<string>;
  today: string;
}): Promise<BillingLine[]> {
  const [{ rows }, records] = await Promise.all([
    getTransactions({ startDate: "2000-01-01", endDate: "2100-01-01", clientId: params.clientId }),
    loadEarlierRecords(params.clientId, "invoice"),
  ]);
  const lines = buildMoneyLines({
    invoices: params.invoices.map((invoice) => ({ ...invoice, jobber_client_id: params.clientId, customer_name: params.name })),
    payments: rows.filter((row) => !params.failed.has(row.id)),
    owed: params.owed,
    today: params.today,
  });
  return addEarlierRecords(sortMoneyLines(lines, null, "desc"), records, params.clientId, params.name);
}
