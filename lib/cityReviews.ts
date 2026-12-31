// Google reviews from customers in one city, for that city's page on the
// website. Only what they posted on Google and the name they posted it under.
// Never throws: the page must open even if this can't load.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { shortReview } from "@/lib/quoteTrustLogic";
import { pickCityReviews } from "@/lib/reviewAsksLogic";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

type Row = { jobber_client_id: string; reviewer_name: string; review_text: string };

export async function getCityReviews(cityName: string, count = 3): Promise<{ name: string; text: string }[]> {
  const { data, error } = await fetchAllRows<Row>((from, to) =>
    supabaseServer
      .from("customer_reviews")
      .select("jobber_client_id, reviewer_name, review_text")
      .eq("left_review", true)
      .not("review_text", "is", null)
      .not("reviewer_name", "is", null)
      .order("jobber_client_id")
      .range(from, to)
  );
  if (error || data.length === 0) return [];

  const customers = await selectByIds<{ jobber_client_id: string; city: string | null }>(
    "customers",
    "jobber_client_id, city",
    "jobber_client_id",
    data.map((row) => row.jobber_client_id)
  );
  const wanted = cityName.trim().toLowerCase();
  const local = new Set(customers.rows.filter((customer) => customer.city?.trim().toLowerCase() === wanted).map((customer) => customer.jobber_client_id));

  return pickCityReviews(
    data.filter((row) => local.has(row.jobber_client_id)).map((row) => ({ name: row.reviewer_name, text: row.review_text })),
    count
  ).map((review) => ({ name: review.name, text: shortReview(review.text, 360) }));
}
