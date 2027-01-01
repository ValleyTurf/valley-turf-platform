import "server-only";

// I/O layer for the Transactions page/CSV export. Combines three
// already-synced Jobber tables in memory rather than adding a new sync
// route or DB view:
//   - jobber_payments        (app/api/jobber/sync-payments) — one row per
//     payment record: amount, date, method, adjustment/transaction
//     status, tip. This is the backbone of the list.
//   - jobber_payment_fees    (app/api/jobber/sync-payment-fees) — the
//     real per-transaction processing fee/surcharge.
//   - jobber_invoices        (app/api/jobber/sync-invoices) — supplies
//     invoice_number and jobber_web_uri (a direct link back to the
//     transaction in Jobber, replacing the little "Open" icon in
//     Jobber's own payments report).
// customers.full_name is preferred over jobber_invoices.customer_name
// for display since it's this app's own source of truth for a client's
// current name; the invoice's name is only used as a fallback if the
// customer record isn't found locally.
//
// jobber_payments and jobber_payment_fees are NOT joined by id, despite
// both nominally being "PaymentRecord" ids — sync-payment-fees.ts's own
// comment explains why: it deliberately goes through the top-level
// Query.paymentRecords field (resolving the polymorphic
// PaymentRecordInterface) specifically because Invoice.paymentRecords
// (what sync-payments.ts uses) is "a plain fee-less PaymentRecord type".
// Two different GraphQL paths reaching what's conceptually the same
// transaction is not a guarantee they expose the same node id — and in
// practice here they don't (this was the root cause of fees always
// showing "$0" on this page for Jobber-sourced transactions). Fees are
// matched to a payment the only way both tables actually agree: same
// invoice + closest matching dollar amount, one fee row consumed per
// match so multiple payments on the same invoice don't all claim the
// same fee.
//
// jobber_payment_fees only ever gets a row for a transaction that
// actually happened in Jobber -- a NATIVE invoice's payment never
// touches Jobber at all, so it can never get a fee record there, and
// every native transaction showed a $0 fee even when Stripe genuinely
// charged a cc/ach fee (Ryan, 2026-09-25). The real fee for those lives
// on the separate native `payments` table (migrations 044/045's
// fee_amount, populated by lib/stripeWebhookProcessor.ts from the
// Charge's balance_transaction), keyed on invoices.id -- NOT on the
// jobber_invoices mirror row's synthetic "native-<uuid>" id
// (lib/payments.ts's nativeMirrorInvoiceId) that jobber_payments/
// jobber_invoices use for every other report. fetchNativeFeesByMirrorIds
// below recovers the real id by stripping that "native-" prefix and
// reads fee_amount from there instead, feeding into the same
// claimClosestFee matching used for Jobber-sourced fees.
import { supabaseServer } from "@/lib/supabase-server";
import { selectByIds } from "@/lib/selectByIds";
import {
  deriveTransactionType,
  paidWithLabel,
  filterTransactionRows,
  sortTransactionRows,
  type SortDirection,
  type TransactionRow,
  type TransactionSortField,
} from "@/lib/transactionFormatting";

export type { TransactionRow, TransactionSortField, SortDirection };

export type TransactionQuery = {
  startDate: string;
  endDate: string;
  // Just this customer's.
  clientId?: string;
  type?: string;
  method?: string;
  search?: string;
  sortField?: TransactionSortField;
  sortDir?: SortDirection;
};

export type TransactionResult = {
  rows: TransactionRow[];
  typeOptions: string[];
  methodOptions: string[];
};

type PaymentRecord = {
  jobber_payment_id: string;
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  amount: number | string;
  payment_date: string | null;
  payment_method: string | null;
  adjustment_type: string | null;
  tip_amount: number | string | null;
  transaction_status: string | null;
};

type FeeRecord = {
  jobber_invoice_id: string | null;
  amount: number | string;
  fee_amount: number | string;
  surcharge_amount: number | string;
};

type MatchableFee = { amount: number; fee: number };

type InvoiceRecord = {
  jobber_invoice_id: string;
  invoice_number: string | null;
  customer_name: string | null;
  jobber_web_uri: string | null;
};

type CustomerRecord = {
  jobber_client_id: string;
  full_name: string | null;
};

function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

const PAGE_SIZE = 1000;

// Ordered explicitly (payment_date, then id as a tiebreaker) so repeated
// .range() calls return a stable, non-overlapping sequence. Without an
// explicit order, Postgres/PostgREST make no guarantee that two separate
// range queries return consistent results — harmless for a single-page
// result (most timeframes), but a real risk of skipped/duplicated rows
// once a range like YTD needs more than one page.
async function fetchAllPayments(
  startDate: string,
  endDate: string,
  clientId?: string
): Promise<PaymentRecord[]> {
  const rows: PaymentRecord[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabaseServer
      .from("jobber_payments")
      .select(
        "jobber_payment_id, jobber_invoice_id, jobber_client_id, amount, payment_date, payment_method, adjustment_type, tip_amount, transaction_status"
      )
      .gte("payment_date", startDate)
      .lte("payment_date", endDate);
    if (clientId) query = query.eq("jobber_client_id", clientId);
    const { data, error } = await query
      .order("payment_date", { ascending: true })
      .order("jobber_payment_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;

    const batch = (data ?? []) as PaymentRecord[];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) break;
  }

  return rows;
}

async function fetchFeesByInvoiceIds(
  ids: string[]
): Promise<Map<string, MatchableFee[]>> {
  const map = new Map<string, MatchableFee[]>();
  const { rows, error } = await selectByIds<FeeRecord>(
    "jobber_payment_fees",
    "jobber_invoice_id, amount, fee_amount, surcharge_amount",
    "jobber_invoice_id",
    ids
  );
  if (error) throw new Error(error);

  for (const row of rows) {
    if (!row.jobber_invoice_id) continue;

    const list = map.get(row.jobber_invoice_id) ?? [];
    list.push({
      amount: toNumber(row.amount),
      fee: toNumber(row.fee_amount) + toNumber(row.surcharge_amount),
    });
    map.set(row.jobber_invoice_id, list);
  }

  return map;
}

// Companion to fetchFeesByInvoiceIds above, for native invoices only.
// mirrorInvoiceIds are jobber_invoices ids of the form "native-<uuid>"
// (nativeMirrorInvoiceId, lib/payments.ts); the native `payments` table
// (migrations 044/045) is keyed on the real invoices.id instead, so each
// id has its "native-" prefix stripped before querying, then mapped back
// to its mirror id so the caller can merge this into the same
// feesByInvoice map fetchFeesByInvoiceIds builds. Only "succeeded"
// payments carry a real captured fee; a manually-recorded cash/check
// payment (lib/payments.ts's recordManualInvoicePayment) also lands here
// with fee_amount left null, which toNumber() below correctly turns into
// $0 -- there was never a processing fee to charge on those.
async function fetchNativeFeesByMirrorIds(
  mirrorInvoiceIds: string[]
): Promise<Map<string, MatchableFee[]>> {
  const map = new Map<string, MatchableFee[]>();

  const mirrorIdByRealId = new Map<string, string>();
  for (const mirrorId of mirrorInvoiceIds) {
    mirrorIdByRealId.set(mirrorId.slice("native-".length), mirrorId);
  }

  const { rows, error } = await selectByIds<{
    invoice_id: string | null;
    amount: number | string;
    fee_amount: number | string | null;
  }>(
    "payments",
    "invoice_id, amount, fee_amount",
    "invoice_id",
    Array.from(mirrorIdByRealId.keys()),
    (query) => query.eq("status", "succeeded")
  );
  if (error) throw new Error(error);

  for (const row of rows) {
    const mirrorId = row.invoice_id ? mirrorIdByRealId.get(row.invoice_id) : undefined;
    if (!mirrorId) continue;

    const list = map.get(mirrorId) ?? [];
    list.push({ amount: toNumber(row.amount), fee: toNumber(row.fee_amount) });
    map.set(mirrorId, list);
  }

  return map;
}

type StripePayment = { stripe_payment_intent_id: string; invoice_id: string | null; method: string | null; fee_amount: number | string | null; stripe_payout_id?: string | null; in_bank_on?: string | null };

// A payment taken through this app is named after its Stripe payment
// ("native-payment-pi_..."), so its fee and method come from that exact
// record, tips left later included.
const stripeIdOf = (paymentId: string) => /^native-(?:payment|tip|refund)-(pi_\w+)$/.exec(paymentId)?.[1] ?? null;

async function fetchStripePayments(paymentIds: string[]): Promise<{ byId: Map<string, StripePayment>; autopaid: Set<string>; bankDays: boolean }> {
  const ids = paymentIds.map(stripeIdOf).filter((id): id is string => Boolean(id));
  const columns = "stripe_payment_intent_id, invoice_id, method, fee_amount";
  const read = (names: string) => selectByIds<StripePayment>("payments", names, "stripe_payment_intent_id", ids);
  // Without migration 178 there's no bank day to show.
  let found = await read(`${columns}, stripe_payout_id, in_bank_on`);
  const bankDays = !found.error;
  if (found.error) found = await read(columns);
  const { rows, error } = found;
  if (error) throw new Error(error);

  // "manual" is someone here pressing Charge Card on File, not autopay.
  const attempts = await selectByIds<{ id: string; invoice_id: string }>(
    "autopay_charge_attempts",
    "id, invoice_id",
    "invoice_id",
    rows.map((row) => row.invoice_id).filter((id): id is string => Boolean(id)),
    (query) => query.eq("succeeded", true).neq("triggered_by", "manual")
  );
  return {
    byId: new Map(rows.map((row) => [row.stripe_payment_intent_id, row])),
    autopaid: new Set(attempts.rows.map((row) => row.invoice_id)),
    bankDays,
  };
}

// Picks the fee record on this invoice whose own payment amount is
// closest to the payment being matched, then removes it from the pool
// (mutates `candidates`) so a second payment on the same invoice can't
// also claim it. Returns 0 if the invoice has no fee records left —
// correct and expected for cash/check payments, which never generate a
// processing fee record in the first place.
//
// Robert Cox / Linda Iverson (Ryan, 2026-09-25): some invoices have TWO
// jobber_payment_fees rows at the exact same amount -- one with the real
// fee, one a $0 duplicate (Jobber's paymentRecords resolution appears to
// sometimes emit both). fetchFeesByInvoiceIds has no ORDER BY, so which
// one lands first in `candidates` is effectively random per invoice --
// on an exact amount-diff tie, prefer the row with the larger fee so a
// genuine fee is never silently shadowed by a $0 duplicate.
function claimClosestFee(candidates: MatchableFee[], amount: number): number {
  if (candidates.length === 0) return 0;

  let bestIndex = 0;
  let bestDiff = Math.abs(candidates[0].amount - amount);

  for (let i = 1; i < candidates.length; i++) {
    const diff = Math.abs(candidates[i].amount - amount);
    if (
      diff < bestDiff ||
      (diff === bestDiff && candidates[i].fee > candidates[bestIndex].fee)
    ) {
      bestDiff = diff;
      bestIndex = i;
    }
  }

  const [claimed] = candidates.splice(bestIndex, 1);
  return claimed.fee;
}

async function fetchInvoicesByIds(ids: string[]): Promise<Map<string, InvoiceRecord>> {
  const { rows, error } = await selectByIds<InvoiceRecord>(
    "jobber_invoices",
    "jobber_invoice_id, invoice_number, customer_name, jobber_web_uri",
    "jobber_invoice_id",
    ids
  );
  if (error) throw new Error(error);
  return new Map(rows.map((row) => [row.jobber_invoice_id, row]));
}

async function fetchCustomerNamesByIds(ids: string[]): Promise<Map<string, string>> {
  const { rows, error } = await selectByIds<CustomerRecord>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    ids
  );
  if (error) throw new Error(error);
  return new Map(rows.filter((row) => row.full_name).map((row) => [row.jobber_client_id, row.full_name as string]));
}

export async function getTransactions(
  query: TransactionQuery
): Promise<TransactionResult> {
  const payments = await fetchAllPayments(query.startDate, query.endDate, query.clientId);

  const invoiceIds = Array.from(
    new Set(payments.map((p) => p.jobber_invoice_id).filter(Boolean))
  );
  // Native invoices' mirror ids (see fetchNativeFeesByMirrorIds' comment
  // above) never appear in jobber_payment_fees -- split them out so
  // their real fee gets looked up on the native payments table instead.
  const nativeInvoiceIds = invoiceIds.filter((id) => id.startsWith("native-"));
  const jobberInvoiceIds = invoiceIds.filter((id) => !id.startsWith("native-"));
  const clientIds = Array.from(
    new Set(
      payments
        .map((p) => p.jobber_client_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const [jobberFeesByInvoice, nativeFeesByInvoice, invoiceMap, customerNameMap, stripePayments] =
    await Promise.all([
      fetchFeesByInvoiceIds(jobberInvoiceIds),
      fetchNativeFeesByMirrorIds(nativeInvoiceIds),
      fetchInvoicesByIds(invoiceIds),
      fetchCustomerNamesByIds(clientIds),
      fetchStripePayments(payments.map((p) => p.jobber_payment_id)),
    ]);

  // Disjoint key sets (native- prefix vs. not), so a plain merge can't
  // clobber either side.
  const feesByInvoice = new Map([...jobberFeesByInvoice, ...nativeFeesByInvoice]);

  // Payments need to be matched against their invoice's fee candidates in
  // a stable order (oldest-first, same as fetchAllPayments) so that if
  // an invoice genuinely has two payments of different amounts, each one
  // reliably claims the fee record closest to itself rather than
  // whichever happens to be processed first.
  const allRows: TransactionRow[] = payments
    .flatMap((payment) => {
      const invoice = invoiceMap.get(payment.jobber_invoice_id);
      const clientName =
        (payment.jobber_client_id &&
          customerNameMap.get(payment.jobber_client_id)) ||
        invoice?.customer_name ||
        "Unknown Customer";

      const amount = toNumber(payment.amount);
      const candidates = feesByInvoice.get(payment.jobber_invoice_id);
      const stripe = stripePayments.byId.get(stripeIdOf(payment.jobber_payment_id) ?? "");
      const isTip = payment.jobber_payment_id.startsWith("native-tip-");
      const stripeFee = toNumber(stripe?.fee_amount);

      const row: TransactionRow = {
        id: payment.jobber_payment_id,
        date: payment.payment_date,
        clientId: payment.jobber_client_id,
        clientName,
        type: deriveTransactionType(payment.adjustment_type),
        method: paidWithLabel(
          payment.payment_method,
          stripe ? { method: stripe.method, fee: stripeFee, amount: Math.abs(amount), autopay: !isTip && stripePayments.autopaid.has(stripe.invoice_id ?? "") } : null
        ),
        invoiceId: payment.jobber_invoice_id,
        invoiceNumber: invoice?.invoice_number ?? null,
        jobberWebUri: invoice?.jobber_web_uri ?? null,
        amount,
        tip: toNumber(payment.tip_amount),
        bank:
          stripe && stripePayments.bankDays && amount > 0
            ? stripe.stripe_payout_id && stripe.in_bank_on
              ? { payoutId: stripe.stripe_payout_id, day: stripe.in_bank_on }
              : null
            : undefined,
        fee: stripe ? (amount > 0 ? stripeFee : 0) : candidates ? claimClosestFee(candidates, amount) : 0,
      };

      // Jobber doesn't add a separate refund record; it flips the original
      // payment's status to REFUNDED. Show the refund as its own negative
      // line so totals net out. Jobber doesn't give the refund's date here,
      // so it is dated with the payment.
      if (amount > 0 && /refund/i.test(payment.transaction_status ?? "")) {
        return [
          row,
          {
            ...row,
            id: `${payment.jobber_payment_id}-refund`,
            type: "Refund",
            amount: -amount,
            tip: -row.tip,
            fee: 0,
            bank: undefined,
          },
        ];
      }

      return [row];
    });

  // Filter dropdown options are built from everything in the date range
  // BEFORE the type/method filters are applied, so the dropdowns always
  // reflect what's actually possible to pick, not just what's currently
  // showing.
  const typeOptions = Array.from(new Set(allRows.map((row) => row.type))).sort();
  const methodOptions = Array.from(
    new Set(allRows.map((row) => row.method))
  ).sort();

  const filtered = filterTransactionRows(allRows, {
    type: query.type,
    method: query.method,
    search: query.search,
  });

  const sorted = sortTransactionRows(
    filtered,
    query.sortField ?? "date",
    query.sortDir ?? "desc"
  );

  return { rows: sorted, typeOptions, methodOptions };
}
