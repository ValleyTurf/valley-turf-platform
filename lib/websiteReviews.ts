// Reviews featured on the marketing site (migration 142; Settings >
// Website Reviews). Tolerant of the table not existing yet.
import "server-only";
import { withoutQuoteMarks } from "@/lib/quoteTrustLogic";
import { supabaseServer } from "@/lib/supabase-server";

export type FeaturedReview = { id: string; name: string; quote: string; sortOrder: number };

export async function listFeaturedReviews(): Promise<FeaturedReview[]> {
  const { data, error } = await supabaseServer
    .from("website_featured_reviews")
    .select("id, reviewer_name, quote, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error || !data) return [];

  return data.map((row) => ({
    id: row.id as string,
    name: row.reviewer_name as string,
    // The pages add their own quote marks.
    quote: withoutQuoteMarks(row.quote as string),
    sortOrder: row.sort_order as number,
  }));
}
