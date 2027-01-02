"use server";

// Buttons for Google reviews, on Marketing > Reviews and the customer page.
// Rules and sending in lib/reviewAsks.ts.
import { revalidatePath } from "next/cache";
import { userWhoCan } from "@/lib/access";
import { recordAuditLog } from "@/lib/auditLog";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";
import { askForReview, loadReviewStatuses, saveReviewStatus } from "@/lib/reviewAsks";
import { matchReviewer, pastedReviews, type NamedCustomer, type ReviewMatch } from "@/lib/reviewAsksLogic";

function refresh(clientId?: string) {
  revalidatePath("/reports/reviews");
  // The city pages show what these customers wrote.
  revalidatePath("/site/service-areas/[city]", "page");
  if (clientId) revalidatePath(`/customers/${encodeURIComponent(clientId)}`);
}

export async function sendReviewAsk(clientId: string, message: string): Promise<{ error: string | null }> {
  const actor = await userWhoCan("reviews", "customers_edit");
  if (!actor) return { error: "You must be signed in." };
  if (!message.trim()) return { error: "Write a message first." };

  const sent = await askForReview(clientId, message, actor);
  if (!sent.ok) return { error: sent.error };
  await recordAuditLog({ actor, action: "create", entityType: "customer", entityId: clientId, entityLabel: "Google review", note: `Asked for a Google review by ${sent.by}` });
  refresh(clientId);
  return { error: null };
}

export type ReviewMark = "left" | "never" | "clear" | { skipVisit: string };

export async function markReview(clientId: string, mark: ReviewMark): Promise<{ error: string | null }> {
  const actor = await userWhoCan("reviews", "customers_edit");
  if (!actor) return { error: "You must be signed in." };

  const changes =
    mark === "left"
      ? { left_review: true, never_ask: false }
      : mark === "never"
        ? { never_ask: true, left_review: false }
        : mark === "clear"
          ? { left_review: false, never_ask: false, reviewer_name: null, skipped_visit_id: null, last_asked_at: null }
          : { skipped_visit_id: mark.skipVisit };
  const error = await saveReviewStatus(clientId, changes, actor.name);
  if (!error) refresh(clientId);
  return { error };
}

// `known` is a customer already marked as this reviewer; saving them again
// only adds what they wrote.
export type FoundReview = ReviewMatch & { text: string | null; known: string | null };

export async function findReviewers(pasted: string): Promise<{ found: FoundReview[]; error: string | null }> {
  if (!(await userWhoCan("reviews", "customers_edit"))) return { found: [], error: "You must be signed in." };

  const reviews = pastedReviews(pasted.slice(0, 200_000));
  if (reviews.length === 0) return { found: [], error: "No names found in that." };

  const [{ rows }, customers] = await Promise.all([
    loadReviewStatuses(),
    fetchAllRows<{ jobber_client_id: string; full_name: string | null; company_name: string | null; city: string | null }>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id, full_name, company_name, city").order("jobber_client_id").range(from, to)
    ),
  ]);
  if (customers.error) return { found: [], error: customers.error.message };

  const people: NamedCustomer[] = customers.data.flatMap((customer) => {
    const name = customer.full_name || customer.company_name;
    return name && customer.jobber_client_id ? [{ id: customer.jobber_client_id, name, city: customer.city }] : [];
  });
  const marked = rows.filter((row) => row.left_review);
  const markedIds = new Set(marked.map((row) => row.jobber_client_id));
  const byReviewer = new Map(marked.flatMap((row) => (row.reviewer_name ? [[row.reviewer_name.toLowerCase(), row.jobber_client_id]] : [])));
  // Marked by hand, so nobody has said which review is theirs.
  const unnamed = new Set(marked.filter((row) => !row.reviewer_name).map((row) => row.jobber_client_id));

  const found = reviews.map(({ reviewer, text }) => {
    const match = matchReviewer(reviewer, people);
    const known = byReviewer.get(reviewer.toLowerCase()) ?? (match.exact && markedIds.has(match.customers[0].id) ? match.customers[0].id : null);
    const options = match.customers.filter((customer) => !markedIds.has(customer.id) || unnamed.has(customer.id));
    return {
      ...match,
      text,
      known,
      customers: options.length > 0 ? options : people.filter((customer) => unnamed.has(customer.id)),
      exact: match.exact && options.length === 1,
    };
  });
  return { found, error: null };
}

export async function saveReviewers(picked: { clientId: string; reviewer: string; text: string | null }[]): Promise<{ error: string | null }> {
  const actor = await userWhoCan("reviews", "customers_edit");
  if (!actor) return { error: "You must be signed in." };

  for (const { clientId, reviewer, text } of picked.slice(0, 500)) {
    const error = await saveReviewStatus(clientId, { left_review: true, never_ask: false, reviewer_name: reviewer, ...(text ? { review_text: text } : {}) }, actor.name);
    if (error) return { error };
  }
  refresh();
  return { error: null };
}
