// Card/ACH processing fees per invoice, keyed by jobber_invoices id. The
// one place job costing and the customer pages get this from (Ryan,
// 2026-12-24: every native invoice showed a $0 fee on Job Costing
// Analytics, because only Jobber's fees were ever looked up there).
//   - Jobber: jobber_payment_fees ties a payment to its invoice.
//   - Native: payments ties a Stripe charge to its invoice.
// The amount comes from the matching `expenses` row (source
// "processing_fee"), the same row Profit & Loss counts.
import "server-only";
import { selectByIds } from "@/lib/selectByIds";
import {
  nativeInvoiceIds,
  sumFeesByInvoice,
  type FeeExpense,
  type JobberFeeLink,
  type NativePaymentFee,
} from "@/lib/processingFeesLogic";

async function rowsFor<T>(table: string, columns: string, idColumn: string, ids: string[]): Promise<T[]> {
  if (ids.length === 0) return [];
  const { rows, error } = await selectByIds<T>(table, columns, idColumn, ids);
  if (error) throw new Error(`Couldn't load processing fees (${table}): ${error}`);
  return rows;
}

export async function fetchProcessingFeesByInvoice(jobberInvoiceIds: string[]): Promise<Map<string, number>> {
  const [jobberLinks, allNativePayments] = await Promise.all([
    rowsFor<JobberFeeLink>(
      "jobber_payment_fees",
      "jobber_payment_record_id, jobber_invoice_id",
      "jobber_invoice_id",
      jobberInvoiceIds.filter((id) => !id.startsWith("native-"))
    ),
    rowsFor<NativePaymentFee & { status: string }>(
      "payments",
      "invoice_id, stripe_charge_id, fee_amount, status",
      "invoice_id",
      nativeInvoiceIds(jobberInvoiceIds)
    ),
  ]);

  // Stripe keeps its fee on a refund, so a refunded payment still cost it.
  const nativePayments = allNativePayments.filter((p) => p.status === "succeeded" || p.status === "refunded");

  const [jobberExpenses, nativeExpenses] = await Promise.all([
    rowsFor<FeeExpense & { source: string }>(
      "expenses",
      "jobber_payment_record_id, amount, source",
      "jobber_payment_record_id",
      jobberLinks.map((r) => r.jobber_payment_record_id)
    ),
    rowsFor<FeeExpense & { source: string }>(
      "expenses",
      "stripe_charge_id, amount, source",
      "stripe_charge_id",
      nativePayments.map((p) => p.stripe_charge_id ?? "").filter(Boolean)
    ),
  ]);

  const isFee = (row: { source: string }) => row.source === "processing_fee";
  return sumFeesByInvoice({
    jobberLinks,
    jobberExpenses: jobberExpenses.filter(isFee),
    nativePayments,
    nativeExpenses: nativeExpenses.filter(isFee),
  });
}
