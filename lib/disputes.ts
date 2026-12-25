// Card disputes (chargebacks): saved from Stripe, with an email and a push
// when one opens, when its deadline is close, and when it's decided (Ryan,
// 2026-12-25). Stripe's webhook brings them in right away if its
// "charge.dispute" events are turned on; the daily Stripe check
// (app/api/ops/repair-stripe-fees) finds them either way.
import "server-only";
import type Stripe from "stripe";
import { supabaseServer } from "@/lib/supabase-server";
import { getStripeClient } from "@/lib/stripe";
import { sendPush } from "@/lib/webPush";
import { getUnreadMessageCount } from "@/lib/contactHistory";
import { sendDisputeAlertEmail } from "@/lib/notifications";
import { formatCurrencyPrecise as money, formatDateOnly } from "@/lib/format";
import { disputeAlert, disputeReason, disputeStage } from "@/lib/disputesLogic";

export type CardDispute = {
  stripe_dispute_id: string;
  stripe_payment_intent_id: string | null;
  jobber_client_id: string | null;
  customer_name: string | null;
  invoice_number: string | null;
  amount: number | string;
  reason: string | null;
  status: string;
  respond_by: string | null;
};

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);
const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

export function disputeUrl(dispute: Pick<CardDispute, "stripe_payment_intent_id">): string {
  return dispute.stripe_payment_intent_id
    ? `https://dashboard.stripe.com/payments/${dispute.stripe_payment_intent_id}`
    : "https://dashboard.stripe.com/disputes";
}

export async function recordDispute(dispute: Stripe.Dispute): Promise<void> {
  const paymentIntentId = idOf(dispute.payment_intent);

  let invoice: { id: string; invoice_number: string; customer_name: string | null; jobber_client_id: string | null } | null = null;
  if (paymentIntentId) {
    const { data: payment } = await supabaseServer
      .from("payments")
      .select("invoice_id")
      .eq("stripe_payment_intent_id", paymentIntentId)
      .maybeSingle();
    if (payment?.invoice_id) {
      const { data } = await supabaseServer
        .from("invoices")
        .select("id, invoice_number, customer_name, jobber_client_id")
        .eq("id", payment.invoice_id as string)
        .maybeSingle();
      invoice = data;
    }
  }

  const row = {
    stripe_dispute_id: dispute.id,
    stripe_payment_intent_id: paymentIntentId,
    invoice_id: invoice?.id ?? null,
    jobber_client_id: invoice?.jobber_client_id ?? null,
    customer_name: invoice?.customer_name ?? dispute.evidence?.customer_name ?? null,
    invoice_number: invoice?.invoice_number ?? null,
    amount: dispute.amount / 100,
    reason: dispute.reason ?? null,
    status: dispute.status,
    respond_by: iso(dispute.evidence_details?.due_by),
    opened_at: iso(dispute.created) ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error } = await supabaseServer
    .from("card_disputes")
    .upsert(row, { onConflict: "stripe_dispute_id" })
    .select("alerted")
    .single();
  if (error) throw new Error(`Couldn't save the card dispute: ${error.message}`);

  const alerted = (saved?.alerted as string | null) ?? null;
  const next = disputeAlert({ status: row.status, respondBy: row.respond_by }, alerted);
  if (!next) return;

  // Claim the alert first, so the webhook and the daily check can't both
  // send it.
  const claim = supabaseServer.from("card_disputes").update({ alerted: next }).eq("stripe_dispute_id", dispute.id);
  const { data: claimed } = await (alerted === null ? claim.is("alerted", null) : claim.eq("alerted", alerted)).select(
    "stripe_dispute_id"
  );
  if (!claimed || claimed.length === 0) return;

  const who = row.customer_name ?? "A customer";
  const amount = money(row.amount);
  const due = row.respond_by ? formatDateOnly(row.respond_by) : null;
  const text =
    next === "won"
      ? { title: `Dispute won: ${who}`, body: `You keep the ${amount}.` }
      : next === "lost"
        ? { title: `Dispute lost: ${who}`, body: `Their bank kept the ${amount}, and Stripe takes it out of a deposit.` }
        : {
            title: `${next === "respond-soon" ? "Dispute due soon" : "Card dispute"}: ${who}, ${amount}`,
            body: `${disputeReason(row.reason)}.${due ? ` Answer in Stripe by ${due}.` : ""}`,
          };

  await Promise.all([
    sendDisputeAlertEmail({
      ...text,
      invoiceNumber: row.invoice_number,
      needsAnswer: next.startsWith("respond"),
      url: disputeUrl(row),
    }),
    sendPush("card_dispute", {
      ...text,
      url: "/dashboard",
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    }),
  ]);
}

// The daily look at Stripe. New ones, changed ones and close deadlines.
export async function checkDisputes(): Promise<number> {
  const list = await getStripeClient().disputes.list({ limit: 50 });
  for (const dispute of list.data) await recordDispute(dispute);
  return list.data.length;
}

// Disputes still waiting on an answer from us, soonest deadline first.
export async function listDisputesToAnswer(): Promise<CardDispute[]> {
  const { data, error } = await supabaseServer
    .from("card_disputes")
    .select(
      "stripe_dispute_id, stripe_payment_intent_id, jobber_client_id, customer_name, invoice_number, amount, reason, status, respond_by"
    )
    .in("status", ["needs_response", "warning_needs_response"])
    .order("respond_by", { ascending: true, nullsFirst: false });

  // Migration 161 not run yet: nothing to show.
  if (error) return [];
  return (data as CardDispute[]).filter(
    (d) => disputeStage(d.status) === "respond" && (!d.respond_by || Date.parse(d.respond_by) > Date.now())
  );
}
