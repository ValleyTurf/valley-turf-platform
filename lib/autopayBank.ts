// A bank (ACH) autopay debit is started right away but clears days later
// and can still be returned (insufficient funds, closed account, the
// customer's bank rejecting it). lib/autopay.ts records the attempt as
// successful when the debit starts, so that nothing charges the invoice a
// second time while it is in flight. If Stripe then reports the payment
// failed, this turns that attempt back into a failure so it shows in the
// daily digest and the normal overdue reminders take over, and tells staff
// right away.
//
// A card decline is reported synchronously and never leaves a successful
// attempt behind, so this does nothing for cards.
import "server-only";
import type Stripe from "stripe";
import { supabaseServer } from "@/lib/supabase-server";
import { sendPush } from "@/lib/webPush";
import { getUnreadMessageCount } from "@/lib/contactHistory";
import { notifyCustomerOfFailedAutopay } from "@/lib/autopayFailureNotice";

export async function markAutopayBankDebitFailed(
  paymentIntent: Stripe.PaymentIntent,
  invoiceId: string | null
): Promise<void> {
  if (paymentIntent.metadata?.source !== "autopay" || !invoiceId) return;
  if (!paymentIntent.payment_method_types?.includes("us_bank_account")) return;

  const { data: invoice } = await supabaseServer
    .from("invoices")
    .select("invoice_number, customer_name, total, status, jobber_client_id")
    .eq("id", invoiceId)
    .maybeSingle();

  // Already paid some other way (the customer used the Pay Now link, or it
  // was marked paid by hand): nothing to flag.
  if (!invoice || invoice.status === "paid") return;

  const { data: attempts } = await supabaseServer
    .from("autopay_charge_attempts")
    .select("id")
    .eq("invoice_id", invoiceId)
    .eq("succeeded", true)
    .order("created_at", { ascending: false })
    .limit(1);

  const attemptId = attempts?.[0]?.id as string | undefined;

  // No successful attempt on record: nothing was in flight from here.
  if (!attemptId) return;

  const reason = paymentIntent.last_payment_error?.message?.trim() || "the bank returned the payment";
  const message = `Bank debit failed: ${reason}`.slice(0, 500);

  const { error } = await supabaseServer
    .from("autopay_charge_attempts")
    .update({ succeeded: false, error: message })
    .eq("id", attemptId);

  if (error) {
    console.error("Failed to mark the autopay bank debit as failed:", error.message);
  }

  // Tell the customer too, with a link to update their payment method
  // (lib/autopayFailureNotice.ts; once per invoice).
  if (invoice.jobber_client_id) {
    await notifyCustomerOfFailedAutopay({
      invoiceId,
      invoiceNumber: invoice.invoice_number as string,
      amount: Number(invoice.total),
      jobberClientId: invoice.jobber_client_id as string,
      kind: "bank",
    });
  }

  // Admins only; sendPush never throws.
  await sendPush("autopay_failed", {
    title: `Bank payment returned: ${invoice.customer_name ?? "Customer"}`,
    body: `Invoice ${invoice.invoice_number} ($${Number(invoice.total).toFixed(2)}): ${reason}`.slice(0, 180),
    url: invoice.jobber_client_id
      ? `/customers/${encodeURIComponent(invoice.jobber_client_id as string)}`
      : "/invoices",
    badgeCount: await getUnreadMessageCount().catch(() => 0),
  });
}
