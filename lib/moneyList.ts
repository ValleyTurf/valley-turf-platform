// Reads what Invoices & Payments lists for a set of dates: every invoice
// paid in them, everything still owed or not sent whatever its age, and any
// other invoice sent in them that no payment was ever recorded for (void,
// written off). Lines are built in lib/moneyListLogic.ts.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { buildMoneyLines, type ListInvoice, type MoneyLine } from "@/lib/moneyListLogic";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { startEarly } from "@/lib/startEarly";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";
import { getTransactions } from "@/lib/transactions";

const COLUMNS = "jobber_invoice_id, jobber_client_id, invoice_number, customer_name, subject, status, issue_date, due_date, total";

export async function loadMoneyList(range: {
  startDate: string;
  endDate: string;
  today: string;
}): Promise<{ lines: MoneyLine[]; missingBankDays: boolean }> {
  const [{ rows: payments }, open, drafts, sent] = await Promise.all([
    getTransactions({ startDate: range.startDate, endDate: range.endDate }),
    fetchOutstandingInvoices(),
    fetchAllRows<ListInvoice>((from, to) =>
      supabaseServer.from("jobber_invoices").select(COLUMNS).ilike("status", "draft").order("jobber_invoice_id").range(from, to),
    ),
    fetchAllRows<ListInvoice>((from, to) =>
      supabaseServer
        .from("jobber_invoices")
        .select(COLUMNS)
        .gte("issue_date", range.startDate)
        .lte("issue_date", range.endDate)
        .order("jobber_invoice_id")
        .range(from, to),
    ),
  ]);
  const problem = drafts.error ?? sent.error;
  if (problem) throw new Error(problem.message);

  const invoices = new Map([...drafts.data, ...sent.data].map((invoice) => [invoice.jobber_invoice_id, invoice]));
  const shown = new Set([
    ...payments.flatMap((row) => (row.invoiceId ? [row.invoiceId] : [])),
    ...open.map((invoice) => invoice.jobber_invoice_id),
    ...drafts.data.map((invoice) => invoice.jobber_invoice_id),
  ]);

  const moreEarly = startEarly(
    selectByIds<ListInvoice>(
      "jobber_invoices",
      COLUMNS,
      "jobber_invoice_id",
      Array.from(shown).filter((id) => !invoices.has(id)),
    ),
  );
  // Sent in these dates but not paid in them: paid at another time (that's
  // where it's listed), or never.
  const rest = sent.data.map((invoice) => invoice.jobber_invoice_id).filter((id) => !shown.has(id));
  const paidElsewhere = await selectByIds<{ jobber_payment_id: string; jobber_invoice_id: string }>(
    "jobber_payments",
    "jobber_payment_id, jobber_invoice_id",
    "jobber_invoice_id",
    rest,
  );
  if (paidElsewhere.error) throw new Error(paidElsewhere.error);
  const more = await moreEarly;
  if (more.error) throw new Error(more.error);
  for (const invoice of more.rows) invoices.set(invoice.jobber_invoice_id, invoice);

  const elsewhere = new Set(paidElsewhere.rows.map((row) => row.jobber_invoice_id));
  for (const id of rest) if (!elsewhere.has(id)) shown.add(id);

  const old = new Date(Date.parse(range.today) - 2 * 86_400_000).toISOString().slice(0, 10);
  return {
    lines: buildMoneyLines({
      invoices: Array.from(shown).flatMap((id) => invoices.get(id) ?? []),
      payments,
      owed: new Map(open.map((invoice) => [invoice.jobber_invoice_id, Number(invoice.outstanding_balance)])),
      today: range.today,
    }),
    missingBankDays: payments.some((row) => row.bank === null && (row.date ?? "") <= old),
  };
}
