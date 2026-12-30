// Reads which plans a quote can offer, and saves the one that's picked.
import "server-only";
import { formatCurrency } from "@/lib/format";
import { sendQuotePlanAlert } from "@/lib/notifications";
import { phoenixToday } from "@/lib/phoenixDate";
import { isOneTime, planOffers, turfRange, type PlanOffer } from "@/lib/quotePlansLogic";
import { supabaseServer } from "@/lib/supabase-server";

export type QuotePlans = { offers: PlanOffer[]; chosen: { key: string; price: number } | null };

const NONE: QuotePlans = { offers: [], chosen: null };

export async function loadQuotePlans(quoteId: string): Promise<QuotePlans> {
  // Everything, so the page still works before migration 173 is run.
  const { data: quote } = await supabaseServer.from("quotes").select("*").eq("id", quoteId).maybeSingle();
  if (!quote) return NONE;
  if (quote.plan_choice) {
    return { offers: [], chosen: { key: quote.plan_choice as string, price: Number(quote.plan_price ?? 0) } };
  }
  if (!isOneTime(quote.service_category as string | null)) return NONE;

  const clientId = quote.customer_id as string | null;
  const [priceResult, customerResult, leadResult, planResult] = await Promise.all([
    supabaseServer.from("service_pricing").select("service_name, turf_size_range, price"),
    clientId
      ? supabaseServer.from("customers").select("turf_size_range, turf_size_sqft").eq("jobber_client_id", clientId).maybeSingle()
      : null,
    quote.lead_id ? supabaseServer.from("leads").select("turf_size_range").eq("id", quote.lead_id).maybeSingle() : null,
    clientId ? supabaseServer.from("recurring_customers").select("jobber_client_id").eq("jobber_client_id", clientId).limit(1) : null,
  ]);
  // Already on a plan.
  if ((planResult?.data ?? []).length > 0) return NONE;

  const prices = (priceResult.data ?? []).map((row) => ({
    serviceName: row.service_name as string,
    turfSizeRange: row.turf_size_range as string,
    price: Number(row.price),
  }));
  const customer = customerResult?.data;
  const range = turfRange(
    {
      size: quote.turf_size_range as string | null,
      service: quote.service_category as string | null,
      price: quote.price_total === null ? null : Number(quote.price_total),
    },
    { size: ((customer?.turf_size_range ?? leadResult?.data?.turf_size_range) as string | null) ?? null, sqft: customer?.turf_size_sqft ? Number(customer.turf_size_sqft) : null },
    prices
  );
  return { offers: planOffers(range, prices), chosen: null };
}

// Saves the plan at the price on the page, puts "set up the plan" on the
// Task List, and tells staff. The schedule is theirs to set.
export async function saveQuotePlan(quoteId: string, offer: PlanOffer): Promise<void> {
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
