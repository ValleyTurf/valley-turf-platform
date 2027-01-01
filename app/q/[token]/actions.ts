"use server";

// Public actions for the unauthenticated /q/[token] quote page —
// deliberately does NOT import getCurrentUser/requireAdmin. The only
// thing standing in for auth here is knowledge of the unguessable
// public_token, same trust model as the /r/[slug] campaign links.
//
// Plain server actions with a redirect-back-with-query-param result,
// not useActionState — that would need a "use client" wrapper, and
// this page has no other reason to ship any client JS at all. Classic
// Post/Redirect/Get: the action does the work and redirects to a GET
// URL carrying the outcome, the page reads that on its next render.
import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { recordAuditLog } from "@/lib/auditLog";
import { logContactHistory } from "@/lib/contactHistory";
import { declineNote, declineReason, NOT_READY } from "@/lib/declineReasons";
import { formatCurrency } from "@/lib/format";
import { computeDisplayStatus, isQuoteStatus } from "@/lib/quotes";
import { nextOccurrenceDate } from "@/lib/nativeRecurrence";
import { phoenixToday } from "@/lib/phoenixDate";
import { attemptQuoteJobConversion } from "@/lib/quoteJobConversion";
import { sendQuoteConfirmation } from "@/lib/quoteConfirmation";
import { ensureCustomerForQuote } from "@/lib/quoteCustomer";
import { loadQuotePlans, saveQuotePlan } from "@/lib/quotePlans";
import { pickPlan } from "@/lib/quotePlansLogic";
import {
  sendQuoteViewedAlert,
  sendQuoteAcceptedAlert,
  sendQuoteDeclinedAlert,
  sendQuoteInterestAlert,
  sendQuoteQuestionAlert,
} from "@/lib/notifications";

// Staff-facing "here's what's live" link -- same hardcoded production
// domain the quotes/[id] detail page already uses for its own Shareable
// Link section, rather than pulling in getBaseUrl() here.
function quoteUrlFor(token: string): string {
  return `https://go.valleyturfrevival.com/q/${token}`;
}

async function savePickedPlan(quoteId: string, formData: FormData): Promise<boolean> {
  const { prices } = await loadQuotePlans(quoteId);
  const plan = pickPlan(prices, formData.get("plan"), formData.get("often"));
  if (plan) await saveQuotePlan(quoteId, plan);
  return plan !== null;
}

// "I'm not ready yet": a task to check back in 3 months (Ryan, 2026-12-31).
async function addCheckBackTask(quoteId: string): Promise<void> {
  const { data: quote } = await supabaseServer
    .from("quotes")
    .select("quote_number, recipient_name, customer_id, price_total, response_note")
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote) return;

  const price = quote.price_total === null ? "" : `, ${formatCurrency(quote.price_total)}`;
  const { error } = await supabaseServer.from("tasks").insert({
    description: `Check back with ${quote.recipient_name} about quote #${quote.quote_number}${price}. They said: ${quote.response_note}`,
    created_by_name: "Quote page",
    due_on: nextOccurrenceDate(phoenixToday(), "quarterly"),
    ...(quote.customer_id ? { jobber_client_id: quote.customer_id } : {}),
  });
  if (error) console.error("Couldn't add the check-back task:", error.message);
}

async function respond(
  token: string,
  decision: "accepted" | "declined",
  note: string | null,
  picked: FormData | null = null
): Promise<void> {
  const { data: quote, error: fetchError } = await supabaseServer
    .from("quotes")
    .select("id, quote_number, status, expires_at, recipient_name")
    .eq("public_token", token)
    .single();

  if (fetchError || !quote || !isQuoteStatus(quote.status)) {
    redirect(`/q/${token}?result=error`);
  }

  const displayStatus = computeDisplayStatus(quote.status, quote.expires_at);

  if (displayStatus !== "sent") {
    redirect(`/q/${token}?result=error`);
  }

  const { error } = await supabaseServer
    .from("quotes")
    .update({
      status: decision,
      responded_at: new Date().toISOString(),
      response_note: note,
      updated_at: new Date().toISOString(),
    })
    .eq("id", quote.id);

  if (error) {
    redirect(`/q/${token}?result=error`);
  }

  await recordAuditLog({
    actor: null,
    action: "update",
    entityType: "quote",
    entityId: quote.id,
    entityLabel: `Quote for ${quote.recipient_name}`,
    before: { status: quote.status },
    after: { status: decision },
    note: "Responded via public quote link",
  });

  if (decision === "accepted") {
    // Never blocks/fails the customer's acceptance — see the top of
    // lib/quoteJobConversion.ts for why this is safe to just await and
    // move on regardless of outcome.
    await attemptQuoteJobConversion(quote.id);
    await sendQuoteAcceptedAlert({
      quoteNumber: quote.quote_number,
      recipientName: quote.recipient_name,
      quoteUrl: quoteUrlFor(token),
    });
    // After the job, so the plan's task lands on the right customer. The
    // quote is accepted whatever happens here.
    if (picked) {
      await savePickedPlan(quote.id, picked).catch((cause) => console.error("Plan choice failed:", cause));
    }
    after(() => sendQuoteConfirmation(quote.id, "accepted"));
  } else {
    if (declineReason(note) === NOT_READY) await addCheckBackTask(quote.id);
    await sendQuoteDeclinedAlert({
      quoteNumber: quote.quote_number,
      recipientName: quote.recipient_name,
      quoteUrl: quoteUrlFor(token),
      responseNote: note,
    });
  }

  revalidatePath("/leads");
  revalidatePath("/quotes");
  revalidatePath(`/quotes/${quote.id}`);

  redirect(`/q/${token}?result=${decision}`);
}

export async function acceptQuote(token: string, formData: FormData): Promise<void> {
  await respond(token, "accepted", null, formData);
}

// Picking a plan after the quote was already accepted.
export async function choosePlan(token: string, formData: FormData): Promise<void> {
  const { data: quote } = await supabaseServer.from("quotes").select("id, status").eq("public_token", token).maybeSingle();
  if (!quote || quote.status !== "accepted") redirect(`/q/${token}?result=error`);

  const ok = await savePickedPlan(quote.id, formData);
  if (ok) after(() => sendQuoteConfirmation(quote.id, "plan"));
  revalidatePath("/leads");
  revalidatePath("/quotes");
  revalidatePath(`/quotes/${quote.id}`);
  redirect(`/q/${token}?result=${ok ? "plan" : "error"}`);
}

// Tiered-quote acceptance — the customer picked one of the good/better/
// best options rather than a single flat price, so before doing the same
// status/audit-log work `respond()` does above, this records which tier
// they chose and copies its price onto quotes.price_total. That keeps
// lib/quoteJobConversion.ts (and the quotes list/detail pages) unchanged
// for tiered quotes: everything downstream just reads price_total like
// it always has, it just wasn't populated until now.
export async function acceptQuoteTier(
  token: string,
  tierId: string
): Promise<void> {
  const { data: quote, error: fetchError } = await supabaseServer
    .from("quotes")
    .select("id, quote_number, status, expires_at, pricing_mode, recipient_name")
    .eq("public_token", token)
    .single();

  if (fetchError || !quote || !isQuoteStatus(quote.status)) {
    redirect(`/q/${token}?result=error`);
  }

  if (quote.pricing_mode !== "tiered") {
    redirect(`/q/${token}?result=error`);
  }

  const displayStatus = computeDisplayStatus(quote.status, quote.expires_at);
  if (displayStatus !== "sent") {
    redirect(`/q/${token}?result=error`);
  }

  const { data: tier, error: tierError } = await supabaseServer
    .from("quote_tiers")
    .select("id, quote_id, price")
    .eq("id", tierId)
    .single();

  if (tierError || !tier || tier.quote_id !== quote.id) {
    redirect(`/q/${token}?result=error`);
  }

  const { error } = await supabaseServer
    .from("quotes")
    .update({
      status: "accepted",
      selected_tier_id: tier.id,
      price_total: tier.price,
      responded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", quote.id);

  if (error) {
    redirect(`/q/${token}?result=error`);
  }

  await recordAuditLog({
    actor: null,
    action: "update",
    entityType: "quote",
    entityId: quote.id,
    entityLabel: `Quote for ${quote.recipient_name}`,
    before: { status: quote.status },
    after: { status: "accepted", selected_tier_id: tier.id },
    note: "Accepted a tiered pricing option via public quote link",
  });

  // Never blocks/fails the customer's acceptance — see the top of
  // lib/quoteJobConversion.ts.
  await attemptQuoteJobConversion(quote.id);
  await sendQuoteAcceptedAlert({
    quoteNumber: quote.quote_number,
    recipientName: quote.recipient_name,
    quoteUrl: quoteUrlFor(token),
  });
  after(() => sendQuoteConfirmation(quote.id, "accepted"));

  revalidatePath("/leads");
  revalidatePath("/quotes");
  revalidatePath(`/quotes/${quote.id}`);

  redirect(`/q/${token}?result=accepted`);
}

export async function declineQuote(
  token: string,
  formData: FormData
): Promise<void> {
  await respond(token, "declined", declineNote(formData.get("reason"), formData.get("note")));
}

// A question from the quote page. Lands on their Messages thread, unread
// and waiting for a reply.
export async function askQuoteQuestion(token: string, formData: FormData): Promise<void> {
  const question = String(formData.get("question") ?? "").trim().slice(0, 1000);
  if (!question) redirect(`/q/${token}`);

  const { data: quote } = await supabaseServer
    .from("quotes")
    .select("id, quote_number, status, customer_id, lead_id, recipient_name, recipient_email, recipient_phone, recipient_address")
    .eq("public_token", token)
    .maybeSingle();
  if (!quote || quote.status === "draft") redirect(`/q/${token}?result=error`);

  // Nearly every quote has a customer already.
  const customer = await ensureCustomerForQuote(quote);
  const clientId = customer.ok ? customer.value : null;
  await logContactHistory({
    jobberClientId: clientId,
    channel: quote.recipient_phone ? "sms" : "email",
    direction: "inbound",
    subject: `Question about quote #${quote.quote_number}`,
    summary: question,
    relatedType: "quote",
    relatedId: quote.id,
  });
  await sendQuoteQuestionAlert({
    quoteNumber: quote.quote_number,
    recipientName: quote.recipient_name,
    quoteUrl: `https://go.valleyturfrevival.com/${clientId ? `messages/${encodeURIComponent(clientId)}` : `quotes/${quote.id}`}`,
    question,
  });

  redirect(`/q/${token}?result=asked#question`);
}

// "I'm still interested" on an expired quote. Tells staff once; the price
// is theirs to renew from the quote's page in the CRM.
export async function requestQuoteRenewal(token: string): Promise<void> {
  const { data: quote } = await supabaseServer
    .from("quotes")
    .select("id, quote_number, status, expires_at, recipient_name")
    .eq("public_token", token)
    .maybeSingle();

  if (
    !quote ||
    !isQuoteStatus(quote.status) ||
    computeDisplayStatus(quote.status, quote.expires_at) !== "expired"
  ) {
    redirect(`/q/${token}?result=error`);
  }

  const { data: marked, error } = await supabaseServer
    .from("quotes")
    .update({ renewal_requested_at: new Date().toISOString() })
    .eq("id", quote.id)
    .is("renewal_requested_at", null)
    .select("id");

  // An error means migration 157 hasn't been run; still pass it on.
  if (error) console.error("Couldn't save the renewal request:", error.message);

  if (error || (marked ?? []).length > 0) {
    await sendQuoteInterestAlert({
      quoteNumber: quote.quote_number,
      recipientName: quote.recipient_name,
      quoteUrl: `https://go.valleyturfrevival.com/quotes/${quote.id}`,
    });
    revalidatePath("/leads");
    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quote.id}`);
  }

  redirect(`/q/${token}?result=interested`);
}

// Best-effort "first viewed" timestamp — never blocks or errors the
// page render if it fails. The .is("viewed_at", null) filter means the
// update only actually touches a row (and returns data) the very first
// time this runs for a given quote — every later page load is a no-op,
// which is also how this avoids alerting staff on every repeat visit.
export async function markQuoteViewed(quoteId: string): Promise<void> {
  try {
    const { data } = await supabaseServer
      .from("quotes")
      .update({ viewed_at: new Date().toISOString() })
      .eq("id", quoteId)
      .is("viewed_at", null)
      .select("quote_number, recipient_name, public_token")
      .maybeSingle();

    if (data) {
      await sendQuoteViewedAlert({
        quoteNumber: data.quote_number,
        recipientName: data.recipient_name,
        quoteUrl: quoteUrlFor(data.public_token),
      });
    }
  } catch (error) {
    console.error("Failed to record quote view:", error);
  }
}
