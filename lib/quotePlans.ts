// Reads which plans a quote offers, and saves the one that's picked.
import "server-only";
import { formatCurrency } from "@/lib/format";
import { sendQuotePlanAlert } from "@/lib/notifications";
import { phoenixToday } from "@/lib/phoenixDate";
import { readPlanPrice, type PickedPlan, type PlanPrices } from "@/lib/quotePlansLogic";
import { supabaseServer } from "@/lib/supabase-server";

export type QuotePlans = { prices: PlanPrices; chosen: { key: string; price: number } | null };

export async function loadQuotePlans(quoteId: string): Promise<QuotePlans> {
  // Everything, so the page still works before migration 174 is run.
  const { data: quote } = await supabaseServer.from("quotes").select("*").eq("id", quoteId).maybeSingle();
  return {
    prices: { monthly: readPlanPrice(quote?.plan_monthly_price), full: readPlanPrice(quote?.plan_full_price) },
    chosen: quote?.plan_choice ? { key: quote.plan_choice as string, price: Number(quote.plan_price ?? 0) } : null,
  };
}

// Saves the plan at the price on the page, puts "set up the plan" on the
// Task List, and tells staff. The schedule is theirs to set.
export async function saveQuotePlan(quoteId: string, offer: PickedPlan): Promise<void> {
  const { data: saved, error } = await supabaseServer
    .from("quotes")
    .update({ plan_choice: offer.key, plan_price: offer.price, plan_chosen_at: new Date().toISOString() })
    .eq("id", quoteId)
    .is("plan_choice", null)
    .select("quote_number, recipient_name, customer_id");
  // An error means migration 173 hasn't been run; still pass it on.
  if (error) console.error("Couldn't save the plan choice:", error.message);
  else if ((saved ?? []).length === 0) return; // Picked twice.

  const { data: quote } = await supabaseServer
    .from("quotes")
    .select("quote_number, recipient_name, customer_id")
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote) return;

  const plan = `${offer.label}, ${formatCurrency(offer.price)} a visit`;
  const { error: taskError } = await supabaseServer.from("tasks").insert({
    description: `Set up their plan: ${plan} (quote #${quote.quote_number})`,
    created_by_name: "Quote page",
    due_on: phoenixToday(),
    ...(quote.customer_id ? { jobber_client_id: quote.customer_id } : {}),
  });
  if (taskError) console.error("Couldn't add the plan task:", taskError.message);

  await sendQuotePlanAlert({
    quoteNumber: quote.quote_number as number,
    recipientName: quote.recipient_name as string,
    quoteUrl: `https://go.valleyturfrevival.com/quotes/${quoteId}`,
    plan,
  });
}
