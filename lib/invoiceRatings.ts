// Post-visit satisfaction rating (ROADMAP.md Fresh Ideas #10, Ryan's
// spec 2026-09-11). Reuses invoices.public_token -- the same
// unguessable link already emailed to customers for /pay/[token] -- as
// the /rate/[token] identifier too, rather than minting a second token
// per invoice. See migration 074_add_invoice_ratings.sql.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { sendLowRatingAlert } from "@/lib/notifications";
import { sendPush } from "@/lib/webPush";
import { loadReviewStatus, reviewLink } from "@/lib/reviewAsks";
import { getUnreadMessageCount } from "@/lib/contactHistory";

export type RatableInvoice = {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  jobberClientId: string | null;
  // Set when this invoice already has a rating on file -- lets the
  // /rate/[token] page show "thanks, you already told us" instead of
  // the star picker again on a repeat visit to the link.
  existingScore: number | null;
};

export async function getInvoiceForRating(
  token: string
): Promise<RatableInvoice | null> {
  const { data, error } = await supabaseServer
    .from("invoices")
    .select("id, invoice_number, customer_name, jobber_client_id")
    .eq("public_token", token)
    .maybeSingle();

  if (error || !data) return null;

  const { data: existingRating } = await supabaseServer
    .from("invoice_ratings")
    .select("score")
    .eq("invoice_id", data.id as string)
    .maybeSingle();

  return {
    id: data.id as string,
    invoiceNumber: data.invoice_number as string,
    customerName: data.customer_name as string | null,
    jobberClientId: data.jobber_client_id as string | null,
    existingScore: (existingRating?.score as number | undefined) ?? null,
  };
}

// No point sending someone back to Google who has already left a review.
export async function alreadyReviewed(clientId: string | null): Promise<boolean> {
  return clientId ? Boolean((await loadReviewStatus(clientId))?.left_review) : false;
}

export type SubmitRatingResult =
  | { ok: true; routeToGoogleUrl: string | null }
  | { ok: false; error: string };

// Called from app/rate/[token]/actions.ts's submitRating server action,
// only after the customer has confirmed their pick on the /rate landing
// page -- not directly from the email's star links, which only carry the
// customer to that confirm step. That extra click is deliberate: email
// scanners/security proxies sometimes pre-fetch links inside an email
// before a person ever opens it, and a plain GET-records-the-rating link
// would let that silently record a fake rating (worst case, a fake
// low one that pages Ryan for nothing).
export async function submitInvoiceRating(
  token: string,
  score: number,
  // From an autopay receipt: for us only, never on to Google.
  { internal = false, comment = null }: { internal?: boolean; comment?: string | null } = {}
): Promise<SubmitRatingResult> {
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    return { ok: false, error: "invalid_score" };
  }

  const invoice = await getInvoiceForRating(token);

  if (!invoice) {
    return { ok: false, error: "not_found" };
  }

  // 5 stars goes straight on to Google. Everyone else gets our thank-you
  // page with the same link on it: Google doesn't allow offering it only to
  // happy customers (Ryan, 2026-12-31). Read fresh at click time, not baked into the
  // email at send time, so a change to the Google review URL later
  // applies to every previously-sent invoice email too.
  let routeToGoogleUrl: string | null = null;

  if (score === 5 && !internal && !(await alreadyReviewed(invoice.jobberClientId))) {
    routeToGoogleUrl = await reviewLink();
  }

  const { data: upserted, error: upsertError } = await supabaseServer
    .from("invoice_ratings")
    .upsert(
      {
        invoice_id: invoice.id,
        jobber_client_id: invoice.jobberClientId,
        customer_name: invoice.customerName,
        invoice_number: invoice.invoiceNumber,
        score,
        routed_to_google: routeToGoogleUrl !== null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "invoice_id" }
    )
    .select("alerted_at")
    .single();

  if (upsertError) {
    return { ok: false, error: upsertError.message };
  }

  // Saved on its own, so the rating counts even before migration 177.
  const said = comment?.trim().slice(0, 1000) || null;
  if (said) {
    const { error: commentError } = await supabaseServer.from("invoice_ratings").update({ comment: said }).eq("invoice_id", invoice.id);
    if (commentError) console.error("Rating comment not saved:", commentError.message);
  }

  // Only alert once per invoice -- a re-submit (corrected on the confirm
  // page, or a double-tapped Confirm button) shouldn't page Ryan twice
  // for the same visit.
  if (score <= 4 && !upserted.alerted_at) {
    await sendLowRatingAlert({
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      score,
      comment: said,
      jobberClientId: invoice.jobberClientId,
    });

    // Alongside the text/email alert above. Admins and managers, each
    // able to turn it off (lib/pushKinds.ts). sendPush never throws.
    await sendPush("low_rating", {
      title: `${score}-star rating: ${invoice.customerName ?? "Customer"}`,
      body: said ? said.slice(0, 160) : `Invoice ${invoice.invoiceNumber} was rated ${score} out of 5.`,
      url: invoice.jobberClientId
        ? `/customers/${encodeURIComponent(invoice.jobberClientId)}`
        : "/invoices",
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    });

    await supabaseServer
      .from("invoice_ratings")
      .update({ alerted_at: new Date().toISOString() })
      .eq("invoice_id", invoice.id);
  }

  return { ok: true, routeToGoogleUrl };
}
