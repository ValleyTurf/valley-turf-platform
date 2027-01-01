// Database half of Stripe/Jobber payout matching on Match Deposits
// (migration 135). Suggestion logic is pure, in lib/payoutMatching.ts.
//
// A payout bundles many customer payments (already recorded one by one,
// with their fees, when each was paid), so matching a deposit to it marks
// nothing paid: it only files the deposit as money already counted
// ("Revenue (Already Recorded)", same as a deposit matched to an invoice)
// and remembers which payout it was.
import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getStripeClient } from "@/lib/stripe";
import type { PayoutCandidate, PayoutSource } from "@/lib/payoutMatching";

const LOOKBACK_DAYS = 130;

export async function listPayoutsForMatching(): Promise<PayoutCandidate[]> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);

  const [stripeResult, jobberResult] = await Promise.all([
    supabaseServer
      .from("stripe_payouts")
      .select("stripe_payout_id, status, amount, arrival_date")
      .gte("arrival_date", since),
    supabaseServer
      .from("jobber_payouts")
      .select("jobber_payout_id, payout_status, gross_amount, fee_amount, net_amount, arrival_date")
      .gte("arrival_date", since),
  ]);

  const bad = (status: string | null) => /fail|cancel/i.test(status ?? "");

  const stripe: PayoutCandidate[] = (stripeResult.data ?? [])
    .filter((row) => !bad(row.status as string | null))
    .map((row) => ({
      source: "stripe",
      payoutId: row.stripe_payout_id as string,
      amount: Number(row.amount ?? 0),
      arrivalDate: (row.arrival_date as string | null) ?? null,
      grossAmount: null,
      feeAmount: null,
    }));

  const jobber: PayoutCandidate[] = (jobberResult.data ?? [])
    .filter((row) => !bad(row.payout_status as string | null))
    .map((row) => ({
      source: "jobber",
      payoutId: row.jobber_payout_id as string,
      amount: Number(row.net_amount ?? 0),
      arrivalDate: (row.arrival_date as string | null) ?? null,
      grossAmount: Number(row.gross_amount ?? 0),
      feeAmount: Number(row.fee_amount ?? 0),
    }));

  return [...stripe, ...jobber];
}

// available=false until migration 135 has been run.
export async function listMatchedPayoutIds(): Promise<{ available: boolean; ids: Set<string> }> {
  const { data, error } = await supabaseServer.from("deposit_payout_matches").select("payout_id");

  if (error) return { available: false, ids: new Set() };

  return { available: true, ids: new Set((data ?? []).map((row) => row.payout_id as string)) };
}

export type PayoutBreakdownLine = {
  label: string;
  kind: string;
  customer: string | null;
  paymentIntentId: string | null;
  // Positive for money in (a payment), negative for money out (a refund).
  amount: number;
  fee: number;
};

export type PayoutBreakdown = {
  lines: PayoutBreakdownLine[];
  grossAmount: number;
  feeAmount: number;
  error: string | null;
};

// What a Stripe payout is made of, straight from Stripe: every payment
// (named by customer and invoice where this app knows them), refund and
// fee that went into it.
export async function getStripePayoutBreakdown(payoutId: string): Promise<PayoutBreakdown> {
  try {
    const stripe = getStripeClient();
    const transactions = await stripe.balanceTransactions.list({ payout: payoutId, limit: 100, expand: ["data.source"] });
    const items = transactions.data.filter((tx) => tx.type !== "payout");

    const chargeIds = items
      .map((tx) => (typeof tx.source === "string" ? tx.source : tx.source?.id ?? null))
      .filter((id): id is string => Boolean(id && /^(ch|py)_/.test(id)));

    const { data: payments } = chargeIds.length
      ? await supabaseServer
          .from("payments")
          .select("stripe_charge_id, invoice_id")
          .in("stripe_charge_id", chargeIds)
      : { data: [] as { stripe_charge_id: string; invoice_id: string | null }[] };

    const invoiceIds = (payments ?? [])
      .map((row) => row.invoice_id as string | null)
      .filter((id): id is string => Boolean(id));

    const { data: invoices } = invoiceIds.length
      ? await supabaseServer.from("invoices").select("id, invoice_number, customer_name").in("id", invoiceIds)
      : { data: [] as { id: string; invoice_number: string; customer_name: string | null }[] };

    const invoiceById = new Map((invoices ?? []).map((row) => [row.id as string, row]));
    const invoiceByCharge = new Map(
      (payments ?? []).map((row) => [row.stripe_charge_id as string, invoiceById.get(row.invoice_id as string) ?? null])
    );

    const lines: PayoutBreakdownLine[] = items.map((tx) => {
      const chargeId = typeof tx.source === "string" ? tx.source : tx.source?.id ?? null;
      const invoice = chargeId ? invoiceByCharge.get(chargeId) ?? null : null;
      const kind =
        tx.type === "refund" || tx.type === "payment_refund"
          ? "Refund"
          : tx.type === "charge" || tx.type === "payment"
            ? "Payment"
            : tx.description || tx.type;

      const label = invoice
        ? `${kind}: ${(invoice.customer_name as string | null) ?? "Customer"}, invoice ${invoice.invoice_number as string}`
        : `${kind}${tx.description && kind !== tx.description ? `: ${tx.description}` : ""}`;

      const source = typeof tx.source === "object" && tx.source && "payment_intent" in tx.source ? tx.source.payment_intent : null;
      const paymentIntentId = typeof source === "string" ? source : source?.id ?? null;

      return { paymentIntentId, label, kind, customer: (invoice?.customer_name as string | null) ?? null, amount: tx.amount / 100, fee: tx.fee / 100 };
    });

    return {
      lines,
      grossAmount: lines.reduce((sum, line) => sum + line.amount, 0),
      feeAmount: lines.reduce((sum, line) => sum + line.fee, 0),
      error: transactions.has_more ? "Showing the first 100 items only." : null,
    };
  } catch (error) {
    return {
      lines: [],
      grossAmount: 0,
      feeAmount: 0,
      error: error instanceof Error ? error.message : "Couldn't load this payout from Stripe.",
    };
  }
}

// A deposit that has landed never changes, so what's in it is kept for 30
// days instead of asking Stripe each time.
export async function getLandedPayoutBreakdown(payoutId: string): Promise<PayoutBreakdown> {
  const read = unstable_cache(
    async () => {
      const found = await getStripePayoutBreakdown(payoutId);
      if (found.lines.length === 0) throw new Error(found.error ?? "Stripe lists nothing in this one.");
      return found;
    },
    ["stripe-payout-2", payoutId],
    { revalidate: 30 * 86_400 }
  );
  return read().catch((error) => ({ lines: [], grossAmount: 0, feeAmount: 0, error: error instanceof Error ? error.message : String(error) }));
}

export type MatchPayoutResult = { ok: true; label: string } | { ok: false; error: string };

export async function matchDepositToPayout(params: {
  expenseId: string;
  source: PayoutSource;
  payoutId: string;
  actor: { id: string; name: string } | null;
}): Promise<MatchPayoutResult> {
  const { data: deposit, error: depositError } = await supabaseServer
    .from("expenses")
    .select("id, amount, notes, staff_reviewed")
    .eq("id", params.expenseId)
    .maybeSingle();

  if (depositError || !deposit) return { ok: false, error: "That deposit no longer exists." };
  if (deposit.staff_reviewed) return { ok: false, error: "That deposit was already reviewed." };

  const payouts = await listPayoutsForMatching();
  const payout = payouts.find((row) => row.payoutId === params.payoutId && row.source === params.source);

  if (!payout) return { ok: false, error: "That payout wasn't found." };

  const depositCents = Math.round(Math.abs(Number(deposit.amount)) * 100);

  if (Math.round(payout.amount * 100) !== depositCents) {
    return { ok: false, error: "The payout and the deposit are different amounts." };
  }

  const { error: linkError } = await supabaseServer.from("deposit_payout_matches").insert({
    expense_id: params.expenseId,
    source: params.source,
    payout_id: params.payoutId,
    amount: payout.amount,
    created_by_user_id: params.actor?.id ?? null,
    created_by_name: params.actor?.name ?? null,
  });

  if (linkError) {
    if (/deposit_payout_matches/.test(linkError.message) && /exist|relation/i.test(linkError.message)) {
      return { ok: false, error: "Run migration 135 in Supabase first." };
    }
    if (/duplicate|unique/i.test(linkError.message)) {
      return { ok: false, error: "That payout is already matched to another deposit." };
    }
    return { ok: false, error: linkError.message };
  }

  const label = `${params.source === "stripe" ? "Stripe" : "Earlier"} payout ${params.payoutId}`;
  const note = `Matched to ${label}.`;

  const { error: updateError } = await supabaseServer
    .from("expenses")
    .update({
      ledger_type: "revenue_deposit",
      category: "other",
      job_costing_treatment: null,
      amortization_end_date: null,
      status: "categorized",
      staff_reviewed: true,
      notes: deposit.notes ? `${deposit.notes as string} ${note}` : note,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.expenseId);

  if (updateError) {
    await supabaseServer.from("deposit_payout_matches").delete().eq("expense_id", params.expenseId);
    return { ok: false, error: `Couldn't file the deposit: ${updateError.message}` };
  }

  return { ok: true, label };
}
