"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { supabaseServer } from "@/lib/supabase-server";
import { listFeaturedReviews } from "@/lib/websiteReviews";

type Result = { error: string | null };

async function requireManager() {
  const actor = await getCurrentUser();
  if (!actor || actor.role === "staff") return null;
  return actor;
}

function revalidateSite() {
  revalidatePath("/settings/website-reviews");
  revalidatePath("/site");
  revalidatePath("/site/reviews");
}

export async function addFeaturedReview(input: { name: string; quote: string }): Promise<Result> {
  const actor = await requireManager();
  if (!actor) return { error: "Only an admin or manager can change website reviews." };

  const name = input.name.trim().slice(0, 80);
  const quote = input.quote.trim().slice(0, 2000);
  if (!name || !quote) return { error: "Add the reviewer's name and the review." };

  const existing = await listFeaturedReviews();
  const nextOrder = existing.length ? Math.max(...existing.map((r) => r.sortOrder)) + 1 : 0;

  const { data, error } = await supabaseServer
    .from("website_featured_reviews")
    .insert({ reviewer_name: name, quote, sort_order: nextOrder })
    .select("id")
    .single();

  if (error) {
    return {
      error: /website_featured_reviews/.test(error.message) ? "Run migration 142 in Supabase first." : error.message,
    };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "website_featured_review",
    entityId: data?.id as string,
    entityLabel: `Website review: ${name}`,
    after: { reviewer_name: name, quote },
  });

  revalidateSite();
  return { error: null };
}

export async function removeFeaturedReview(id: string): Promise<Result> {
  const actor = await requireManager();
  if (!actor) return { error: "Only an admin or manager can change website reviews." };

  const { error } = await supabaseServer.from("website_featured_reviews").delete().eq("id", id);
  if (error) return { error: error.message };

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "website_featured_review",
    entityId: id,
    entityLabel: "Website review removed",
  });

  revalidateSite();
  return { error: null };
}

// Moves a review one place up or down the list.
export async function moveFeaturedReview(id: string, direction: "up" | "down"): Promise<Result> {
  const actor = await requireManager();
  if (!actor) return { error: "Only an admin or manager can change website reviews." };

  const reviews = await listFeaturedReviews();
  const index = reviews.findIndex((r) => r.id === id);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || swapWith < 0 || swapWith >= reviews.length) return { error: null };

  const order = reviews.map((r) => r.id);
  [order[index], order[swapWith]] = [order[swapWith], order[index]];

  for (let i = 0; i < order.length; i += 1) {
    const { error } = await supabaseServer
      .from("website_featured_reviews")
      .update({ sort_order: i })
      .eq("id", order[i]);
    if (error) return { error: error.message };
  }

  revalidateSite();
  return { error: null };
}
