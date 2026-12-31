// Picks what the public quote page shows from our website photos and
// reviews.

type Placed = { city: string | null };

const cityKey = (value: string | null) => value?.trim().toLowerCase() ?? "";

// Only the customer's own city when we have a before and after or three
// photos there. Otherwise whatever is newest, from anywhere: never a mix,
// so the heading can name the city.
export function pickPhotos<P extends Placed, S extends Placed>(
  pairs: P[],
  photos: S[],
  city: string | null
): { pairs: P[]; photos: S[]; city: string | null } {
  const wanted = cityKey(city);
  const localPairs = wanted ? pairs.filter((p) => cityKey(p.city) === wanted) : [];
  const localPhotos = wanted ? photos.filter((p) => cityKey(p.city) === wanted) : [];
  const local = localPairs.length > 0 || localPhotos.length >= 3;
  return {
    pairs: (local ? localPairs : pairs).slice(0, 2),
    photos: (local ? localPhotos : photos).slice(0, 3),
    city: local ? city : null,
  };
}

// A long review cut at the end of a sentence, with "..." to say so.
export function shortReview(text: string, max = 240): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const start = clean.slice(0, max + 1);
  const sentence = Math.max(...[". ", "! ", "? "].map((end) => start.lastIndexOf(end)));
  if (sentence > max / 3) return `${start.slice(0, sentence + 1)} ...`;
  return `${start.slice(0, start.lastIndexOf(" "))}...`;
}

// Reviews pasted in with quote marks around them.
export function withoutQuoteMarks(text: string): string {
  return text.trim().replace(/^["\u201c\u201d]+|["\u201c\u201d]+$/g, "").trim();
}
