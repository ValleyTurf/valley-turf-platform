// Fills in the Stripe processing fee on native payments that were saved
// without one. The fee lives on the charge's balance_transaction, which
// Stripe sometimes has not attached yet at the moment the
// payment_intent.succeeded webhook arrives (handlePaymentIntentSucceeded
// in lib/stripeWebhookProcessor.ts fetches it once and, if it is not there
// yet, saves the payment with no fee and never looks again). Those payments
// showed a $0 fee on Transactions and left the fee out of expenses.
//
// This looks at recent succeeded payments with no fee, asks Stripe again,
// and saves the fee, net amount, charge id, and the matching expense row.
// Safe to run any number of times.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { getStripeClient } from "@/lib/stripe";
import { recordStripeProcessingFeeExpense } from "@/lib/paymentFeeExpenses";

const LOOKBACK_DAYS = 120;
const MAX_PER_RUN = 100;

type PaymentRow = {
  stripe_payment_intent_id: string;
  stripe_charge_id: string | null;
  paid_at: string | null;
};

export type StripeFeeRepairResult = {
  checked: number;
  repaired: number;
  stillMissing: number;
  errors: string[];
};

export async function repairMissingStripeFees(): Promise<StripeFeeRepairResult> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();

  const { data, error } = await supabaseServer
    .from("payments")
    .select("stripe_payment_intent_id, stripe_charge_id, paid_at")
    .eq("status", "succeeded")
    .is("fee_amount", null)
    // Cash and check payments recorded by hand ("manual-...") never went
    // through Stripe, so there is no fee to find.
    .not("stripe_payment_intent_id", "like", "manual-%")
    .gte("paid_at", since)
    .order("paid_at", { ascending: false })
    .limit(MAX_PER_RUN);

  if (error) throw new Error(`Could not load payments missing a fee: ${error.message}`);

  const rows = (data ?? []) as PaymentRow[];
  const result: StripeFeeRepairResult = { checked: rows.length, repaired: 0, stillMissing: 0, errors: [] };

  if (rows.length === 0) return result;

  const stripe = getStripeClient();

  for (const row of rows) {
    try {
      let chargeId = row.stripe_charge_id;

      if (!chargeId) {
        const paymentIntent = await stripe.paymentIntents.retrieve(row.stripe_payment_intent_id);
        chargeId =
          typeof paymentIntent.latest_charge === "string"
            ? paymentIntent.latest_charge
            : (paymentIntent.latest_charge?.id ?? null);
      }

      if (!chargeId) {
        result.stillMissing += 1;
        continue;
      }

      const charge = await stripe.charges.retrieve(chargeId, { expand: ["balance_transaction"] });
      const balanceTransaction =
        typeof charge.balance_transaction === "string" ? null : charge.balance_transaction;

      if (!balanceTransaction) {
        result.stillMissing += 1;
        continue;
      }

      const feeAmount = balanceTransaction.fee / 100;
      const netAmount = balanceTransaction.net / 100;

      const { error: updateError } = await supabaseServer
        .from("payments")
        .update({
          fee_amount: feeAmount,
          net_amount: netAmount,
          stripe_charge_id: chargeId,
          updated_at: new Date().toISOString(),
        })
        .eq("stripe_payment_intent_id", row.stripe_payment_intent_id);

      if (updateError) {
        result.errors.push(`${row.stripe_payment_intent_id}: ${updateError.message}`);
        continue;
      }

      await recordStripeProcessingFeeExpense({
        chargeId,
        feeAmount,
        expenseDate: phoenixDayOf(row.paid_at ?? new Date().toISOString()),
      });

      result.repaired += 1;
    } catch (err) {
      // Stripe has no record of this id (for example a payment made with
      // test keys): nothing to repair, not worth an error every day.
      if (err instanceof Error && /No such (payment_intent|charge)/i.test(err.message)) {
        result.stillMissing += 1;
        continue;
      }

      result.errors.push(
        `${row.stripe_payment_intent_id}: ${err instanceof Error ? err.message : "unknown error"}`
      );
    }
  }

  return result;
}
