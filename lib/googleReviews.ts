// Live Google reviews for the marketing site (Ryan's request: show the
// newest Google reviews and the live rating/count, not a static set).
// Requires two env vars in Vercel:
//
//   GOOGLE_PLACES_API_KEY -- a key with "Places API (New)" enabled.
//     (Rewritten 2026-12-15: the legacy Places API can no longer be
//     turned on for newer Google Cloud projects.) Places API (New) has
//     no "newest first" option -- it returns up to 5 reviews Google picks
//     as most relevant -- so the newest of those 5 are shown.
//   GOOGLE_PLACE_ID -- Valley Turf Revival's Google Maps place id,
//     ChIJ03w7iTERXycRBAofGAnr1b8 (from the Maps listing, 2026-12-15).
//
// Until both are set this returns null and callers fall back to the
// static TESTIMONIALS and count in app/site/testimonials.ts, so a missing
// key never breaks a page. Responses are cached for an hour (one call an
// hour across every page that asks), well inside Google's free monthly
// allowance for this request type.
import "server-only";

export type GoogleReview = {
  quote: string;
  name: string;
};

export type GoogleReviewsResult = {
  reviews: GoogleReview[];
  rating: number;
  reviewCount: number;
};

const PLACE_DETAILS_URL = "https://places.googleapis.com/v1/places/";

type NewPlaceReview = {
  rating?: number;
  publishTime?: string;
  text?: { text?: string };
  originalText?: { text?: string };
  authorAttribution?: { displayName?: string };
};

type NewPlaceDetails = {
  rating?: number;
  userRatingCount?: number;
  reviews?: NewPlaceReview[];
  error?: { message?: string; status?: string };
};

// count caps at 5 -- Google's Place Details endpoint never returns more
// than 5 reviews regardless of what's asked for.
export async function fetchLatestGoogleReviews(
  count = 3
): Promise<GoogleReviewsResult | null> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;

  if (!apiKey || !placeId) {
    return null;
  }

  try {
    // Cached for an hour rather than fetched on every page view --
    // reviews don't change minute to minute, and Google's terms cap how
    // long review content may be cached.
    const response = await fetch(`${PLACE_DETAILS_URL}${encodeURIComponent(placeId)}`, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "rating,userRatingCount,reviews",
      },
      next: { revalidate: 3600 },
    });

    const data = (await response.json().catch(() => ({}))) as NewPlaceDetails;

    if (!response.ok || data.error) {
      console.error("Google Places (New) details failed:", response.status, data.error?.message);
      return null;
    }

    const reviews = (data.reviews ?? [])
      .filter((review) => (review.originalText?.text ?? review.text?.text ?? "").trim())
      .slice()
      .sort((a, b) => (b.publishTime ?? "").localeCompare(a.publishTime ?? ""))
      .slice(0, count)
      .map((review) => ({
        quote: (review.originalText?.text ?? review.text?.text ?? "").trim(),
        name: review.authorAttribution?.displayName?.trim() || "Google reviewer",
      }));

    return {
      reviews,
      rating: data.rating ?? 0,
      reviewCount: data.userRatingCount ?? 0,
    };
  } catch (error) {
    console.error("Google Places (New) details error:", error);
    return null;
  }
}
