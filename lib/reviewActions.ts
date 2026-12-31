"use server";

// Buttons for Google reviews, on Marketing > Reviews and the customer page.
// Rules and sending in lib/reviewAsks.ts.
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";
import { askForReview, loadReviewStatuses, saveReviewStatus } from "@/lib/reviewAsks";
import { matchReviewer, reviewerNames, type NamedCustomer, type ReviewMatch } from "@/lib/reviewAsksLogic";

function refresh(clientId?: string) {
  revalidatePath("/reports/reviews");
  if (clientId) revalidatePath(`/customers/${encodeURIComponent(clientId)}`);
}

export async function sendReviewAsk(clientId: string, message: string): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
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
  const actor = await getCurrentUser();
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

export async function findReviewers(pasted: string): Promise<{ matches: ReviewMatch[]; alreadyMarked: number; error: string | null }> {
  if (!(await getCurrentUser())) return { matches: [], alreadyMarked: 0, error: "You must be signed in." };

  const names = reviewerNames(pasted.slice(0, 200_000));
  if (names.length === 0) return { matches: [], alreadyMarked: 0, error: "No names found in that." };

  const [{ rows }, customers] = await Promise.all([
    loadReviewStatuses(),
    fetchAllRows<{ jobber_client_id: string; full_name: string | null; company_name: string | null; city: string | null }>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id, full_name, company_name, city").order("jobber_client_id").range(from, to)
    ),
  ]);
  if (customers.error) return { matches: [], alreadyMarked: 0, error: customers.error.message };

  const people: NamedCustomer[] = customers.data.flatMap((customer) => {
    const name = customer.full_name || customer.company_name;
    return name && customer.jobber_client_id ? [{ id: customer.jobber_client_id, name, city: customer.city }] : [];
  });
  const marked = new Set(rows.filter((row) => row.left_review).map((row) => row.jobber_client_id));
  const all = names.map((name) => matchReviewer(name, people));
  const matches = all.filter((match) => !match.customers.some((customer) => marked.has(customer.id)));
  return { matches, alreadyMarked: all.length - matches.length, error: null };
}

export async function saveReviewers(picked: { clientId: string; reviewer: string }[]): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  if (!actor) return { error: "You must be signed in." };

  for (const { clientId, reviewer } of picked.slice(0, 500)) {
    const error = await saveReviewStatus(clientId, { left_review: true, never_ask: false, reviewer_name: reviewer }, actor.name);
    if (error) return { error };
  }
  refresh();
  return { error: null };
}
