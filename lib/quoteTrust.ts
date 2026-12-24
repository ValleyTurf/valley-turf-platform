// What helps someone say yes on the public quote page: real photos from
// their city and our Google reviews. Everything here is already public on
// the website. Never throws: a quote must open even if this can't load.
import "server-only";
import { GOOGLE_RATING, GOOGLE_REVIEW_COUNT, TESTIMONIALS } from "@/app/site/testimonials";
import { parseOneLineAddress } from "@/lib/addressParse";
import { getSitePairs, type SitePair } from "@/lib/beforeAfter";
import { getFeaturedPhotosWithCity } from "@/lib/featuredGalleryPhotos";
import { fetchLatestGoogleReviews } from "@/lib/googleReviews";
import { nearbyFirst } from "@/lib/quoteTrustLogic";
import { supabaseServer } from "@/lib/supabase-server";
import { listFeaturedReviews } from "@/lib/websiteReviews";

export type QuoteTrust = {
  // Set only when every photo shown is from this city.
  photoCity: string | null;
  pairs: SitePair[];
  photos: { url: string; city: string | null }[];
  reviews: { name: string; quote: string }[];
  rating: number;
  reviewCount: number;
};

async function cityFor(customerId: string | null, address: string | null): Promise<string | null> {
  const fromQuote = parseOneLineAddress(address).city;
  if (fromQuote || !customerId) return fromQuote;
  const { data } = await supabaseServer
    .from("customers")
    .select("city")
    .eq("jobber_client_id", customerId)
    .maybeSingle();
  return ((data?.city as string | null) ?? "").trim() || null;
}

export async function loadQuoteTrust(quote: {
  customerId: string | null;
  address: string | null;
}): Promise<QuoteTrust | null> {
  try {
    const [city, allPairs, allPhotos, live, featured] = await Promise.all([
      cityFor(quote.customerId, quote.address),
      getSitePairs(200),
      getFeaturedPhotosWithCity(),
      fetchLatestGoogleReviews(2),
      listFeaturedReviews(),
    ]);

    const pairs = nearbyFirst(allPairs, city, 2);
    const photos = nearbyFirst(allPhotos, city, 3);
    // Same order as the website: the reviews picked in Settings, then
    // whatever Google sends, then the saved ones.
    const reviews = featured.length > 0 ? featured : live?.reviews?.length ? live.reviews : TESTIMONIALS;

    return {
      photoCity: pairs.allInCity && photos.allInCity ? city : null,
      pairs: pairs.items,
      photos: photos.items.map(({ url, city: photoCity }) => ({ url, city: photoCity })),
      reviews: reviews.slice(0, 2).map(({ name, quote: text }) => ({ name, quote: text })),
      rating: live?.rating || GOOGLE_RATING,
      reviewCount: live?.reviewCount || GOOGLE_REVIEW_COUNT,
    };
  } catch (error) {
    console.error("Quote page photos and reviews failed:", error);
    return null;
  }
}
