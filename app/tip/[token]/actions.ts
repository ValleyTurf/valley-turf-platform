"use server";

// Public action for /tip/[token] -- same trust model as /pay/[token]: the
// unguessable invoice public_token is the only key, no sign-in.
import { redirect } from "next/navigation";
import { getBaseUrl } from "@/lib/baseUrl";
import { createCheckoutSession } from "@/lib/stripeCheckout";
import { supabaseServer } from "@/lib/supabase-server";
import { parseTipCents } from "@/lib/tipLogic";

export async function startTip(token: string, formData: FormData): Promise<void> {
  const { data: invoice } = await supabaseServer
    .from("invoices")
    .select("id, invoice_number, status")
    .eq("public_token", token)
    .maybeSingle();

  if (!invoice || invoice.status === "void" || invoice.status === "draft") {
    redirect(`/tip/${token}?error=${encodeURIComponent("This link doesn't match an invoice we have on file.")}`);
  }

  const preset = formData.get("preset");
  const custom = formData.get("custom");
  const parsed = parseTipCents(typeof preset === "string" && preset ? preset : typeof custom === "string" ? custom : "");

  if ("error" in parsed) {
    redirect(`/tip/${token}?error=${encodeURIComponent(parsed.error)}`);
  }

  const baseUrl = await getBaseUrl();

  // kind=tip (and no invoice_id) tells the Stripe webhook this is a tip on
  // an invoice that is already paid, not a payment of the invoice itself.
  const checkout = await createCheckoutSession({
    description: `Tip for your crew (invoice ${invoice.invoice_number})`,
    amountCents: parsed.cents,
    successUrl: `${baseUrl}/tip/${token}?thanks=1`,
    cancelUrl: `${baseUrl}/tip/${token}`,
    metadata: { kind: "tip", tip_invoice_id: invoice.id as string },
  });

  if (!checkout.ok) {
    redirect(`/tip/${token}?error=${encodeURIComponent(checkout.error)}`);
  }

  redirect(checkout.url);
}
