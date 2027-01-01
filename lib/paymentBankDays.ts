// Notes on each Stripe payment which deposit it was in and the day that
// deposit reached the bank (migration 178). Runs when Stripe says a deposit
// landed, and from Invoices & Payments when a payment there has no day yet,
// which is also how past payments get theirs.
import "server-only";
import { inBatches } from "@/lib/inBatches";
import { getLandedPayoutBreakdown } from "@/lib/payoutMatches";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { listLandedPayouts } from "@/lib/stripePayouts";
import { supabaseServer } from "@/lib/supabase-server";

export async function noteBankDay(payout: { id: string; arrivalDate: string }): Promise<void> {
  const { lines } = await getLandedPayoutBreakdown(payout.id);
  const ids = lines.filter((line) => line.kind === "Payment" && line.paymentIntentId).map((line) => line.paymentIntentId as string);
  if (ids.length === 0) return;

  const { error } = await supabaseServer
    .from("payments")
    .update({ stripe_payout_id: payout.id, in_bank_on: payout.arrivalDate })
    .in("stripe_payment_intent_id", ids);
  if (error) console.error(`Couldn't save the bank day for ${payout.id}:`, error.message);
}

export async function fillBankDays(): Promise<void> {
  try {
    const noted = await fetchAllRows<{ id: string; stripe_payout_id: string }>((from, to) =>
      supabaseServer.from("payments").select("id, stripe_payout_id").not("stripe_payout_id", "is", null).order("id").range(from, to),
    );
    if (noted.error) return; // migration 178 not run yet

    const done = new Set(noted.data.map((row) => row.stripe_payout_id));
    const landed = await listLandedPayouts();
    await inBatches(
      landed.filter((payout) => !done.has(payout.id)),
      1,
      4,
      async ([payout]) => {
        await noteBankDay(payout);
        return { error: null };
      },
    );
  } catch (error) {
    console.error("Couldn't look up bank days:", error);
  }
}
