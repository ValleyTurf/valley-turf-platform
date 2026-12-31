// Tells the customer what they agreed to, by text and email, right after
// they accept a quote or add a plan on their quote page. Not sent when staff
// mark a quote accepted. Never throws: the acceptance is already saved.
import "server-only";
import { getBusiness } from "@/lib/business";
import { planAddedMessage, quoteAcceptedMessage } from "@/lib/customerConfirmationsLogic";
import { isOptedOutOfNotifications, sendManualEmail, sendManualSms } from "@/lib/notifications";
import { planLabel } from "@/lib/quotePlansLogic";
import { supabaseServer } from "@/lib/supabase-server";

export async function sendQuoteConfirmation(quoteId: string, what: "accepted" | "plan"): Promise<void> {
  try {
    const [{ data: quote }, business] = await Promise.all([
      supabaseServer.from("quotes").select("*").eq("id", quoteId).maybeSingle(),
      getBusiness(),
    ]);
    if (!quote || (await isOptedOutOfNotifications(quote.customer_id))) return;

    const plan = quote.plan_choice
      ? { label: planLabel(quote.plan_choice as string), price: Number(quote.plan_price ?? 0) }
      : null;
    if (what === "plan" && !plan) return;

    const { data: tier } = quote.selected_tier_id
      ? await supabaseServer.from("quote_tiers").select("name").eq("id", quote.selected_tier_id).maybeSingle()
      : { data: null };
    const name = quote.recipient_name as string | null;
    const service = [quote.service_category || "Turf cleaning", tier?.name].filter(Boolean).join(" - ");
    const message =
      what === "plan" && plan
        ? planAddedMessage({ name, business, plan })
        : quoteAcceptedMessage({
            name,
            business,
            service,
            price: quote.price_total === null ? null : Number(quote.price_total),
            plan,
            quoteUrl: `https://go.valleyturfrevival.com/q/${quote.public_token}`,
          });

    const shared = { jobberClientId: quote.customer_id as string | null, createdByName: "Automatic reply" };
    await Promise.allSettled([
      quote.recipient_phone ? sendManualSms({ ...shared, toPhone: quote.recipient_phone, body: message.text }) : null,
      quote.recipient_email
        ? sendManualEmail({ ...shared, toEmail: quote.recipient_email, customerName: name, subject: message.subject, body: message.email })
        : null,
    ]);
  } catch (error) {
    console.error("Quote confirmation failed:", error);
  }
}
