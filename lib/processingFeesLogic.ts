// Pure half of lib/processingFees.ts: adds up what card/ACH processing
// cost on each invoice, for Jobber-paid and Stripe-paid invoices alike.

import { toNumber } from "@/lib/format";

// Native invoices sit in jobber_invoices as "native-<invoices.id>"
// (lib/payments.ts).
const NATIVE_PREFIX = "native-";

export function nativeInvoiceIds(jobberInvoiceIds: string[]): string[] {
  return jobberInvoiceIds
    .filter((id) => id.startsWith(NATIVE_PREFIX))
    .map((id) => id.slice(NATIVE_PREFIX.length));
}

export type JobberFeeLink = { jobber_payment_record_id: string; jobber_invoice_id: string | null };
export type NativePaymentFee = {
  invoice_id: string | null;
  stripe_charge_id: string | null;
  fee_amount: number | string | null;
};
export type FeeExpense = {
  jobber_payment_record_id?: string | null;
  stripe_charge_id?: string | null;
  amount: number | string;
};

export function sumFeesByInvoice(input: {
  jobberLinks: JobberFeeLink[];
  jobberExpenses: FeeExpense[];
  nativePayments: NativePaymentFee[];
  nativeExpenses: FeeExpense[];
}): Map<string, number> {
  const result = new Map<string, number>();
  const add = (invoiceId: string, amount: number) => {
    if (amount > 0) result.set(invoiceId, (result.get(invoiceId) ?? 0) + amount);
  };

  const invoiceByRecord = new Map(input.jobberLinks.map((r) => [r.jobber_payment_record_id, r.jobber_invoice_id]));
  for (const row of input.jobberExpenses) {
    const invoiceId = row.jobber_payment_record_id ? invoiceByRecord.get(row.jobber_payment_record_id) : null;
    if (invoiceId) add(invoiceId, toNumber(row.amount));
  }

  // The expense row wins, so a correction made there shows here too. A few
  // early payments have a fee but no charge id to find the expense by;
  // those use the fee saved on the payment.
  const expenseByCharge = new Map(
    input.nativeExpenses.filter((r) => r.stripe_charge_id).map((r) => [r.stripe_charge_id as string, toNumber(r.amount)])
  );
  for (const row of input.nativePayments) {
    if (!row.invoice_id) continue;
    const fromExpense = row.stripe_charge_id ? expenseByCharge.get(row.stripe_charge_id) : undefined;
    add(`${NATIVE_PREFIX}${row.invoice_id}`, fromExpense ?? toNumber(row.fee_amount));
  }

  return result;
}
