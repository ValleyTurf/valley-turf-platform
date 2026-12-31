// Rules for asking customers for a Google review, and for matching reviews
// they've already left to customers. Pure, so it's tested. Database side in
// lib/reviewAsks.ts.

export type ReviewStatus = {
  jobber_client_id: string;
  left_review: boolean;
  reviewer_name: string | null;
  never_ask: boolean;
  skipped_visit_id: string | null;
  last_asked_at: string | null;
};

export const ASK_AGAIN_AFTER_DAYS = 365;

export type ReviewStanding = "left" | "never" | "asked" | "open";

export function reviewStanding(status: ReviewStatus | null | undefined, now: Date): ReviewStanding {
  if (status?.left_review) return "left";
  if (status?.never_ask) return "never";
  if (status?.last_asked_at && now.getTime() - Date.parse(status.last_asked_at) < ASK_AGAIN_AFTER_DAYS * 86_400_000) return "asked";
  return "open";
}

// "Not now" only holds for that visit: once we've been back out, they can
// come up again.
export function canAsk(status: ReviewStatus | null | undefined, visitId: string, now: Date): boolean {
  return reviewStanding(status, now) === "open" && status?.skipped_visit_id !== visitId;
}

// --- Matching pasted Google reviews to customers ---

export type NamedCustomer = { id: string; name: string; city: string | null };
export type ReviewMatch = { reviewer: string; customers: NamedCustomer[]; exact: boolean };

const clean = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Lines around a review that aren't a person's name.
const NOT_A_NAME =
  /^(like|share|reply|edit|delete|more|new|all|sort|newest|reviews?|photos?|helpful|report|respond|response from the owner.*|.*\(owner\)|valley turf revival.*|golden turf care.*|local guide.*|\d.*|.*\bago\b.*|.*\breviews?\b.*|.*\bphotos?\b.*|.*\bstars?\b.*)$/i;
const REVIEW_SIGN = /\breviews?\b|\blocal guide\b|\bago\b|\bstars?\b|★|\b\d\/5\b/i;

// Under a review: the buttons, and our reply.
const REVIEW_END = /^(like|share|reply|edit|delete|response from the owner.*|.*\(owner\)|\+\d+)$/i;
const REVIEW_AGE = /\bago$/i;

export type PastedReview = { reviewer: string; text: string | null };

// Takes anything copied from Google: the whole reviews page, or just a list
// of names. Returns who left a review and what they wrote. A long one Google
// cut short ends in "...".
export function pastedReviews(pasted: string): PastedReview[] {
  const lines = pasted.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const looksLikeName = (line: string) => line.length <= 40 && line.split(" ").length <= 4 && /[a-z]/i.test(line) && !/[.!?,:;]\s*$/.test(line.replace(/\b([a-z]|\d+)\.$/i, "")) && !NOT_A_NAME.test(line);
  // A plain list has no "2 months ago" or "4 reviews" in it.
  const plainList = !lines.some((line) => REVIEW_SIGN.test(line));
  const starts = lines.flatMap((line, i) => (looksLikeName(line) && (plainList || REVIEW_SIGN.test(lines[i + 1] ?? "")) ? [i] : []));

  const found = new Map<string, PastedReview>();
  starts.forEach((start, n) => {
    const reviewer = lines[start].replace(/(\d)\.$/, "$1");
    if (!found.has(clean(reviewer))) found.set(clean(reviewer), { reviewer, text: plainList ? null : reviewText(lines.slice(start + 1, starts[n + 1] ?? lines.length)) });
  });
  return [...found.values()];
}

function reviewText(block: string[]): string | null {
  const age = block.findIndex((line) => REVIEW_AGE.test(line));
  if (age < 0) return null;
  const words: string[] = [];
  for (const line of block.slice(age + 1)) {
    if (REVIEW_END.test(line)) break;
    // The length of a video, or a review of nothing but dots.
    if (!/^\d+:\d\d$/.test(line) && line !== "More") words.push(line);
  }
  const text = words
    .join(" ")
    .replace(/\s+More$/, "")
    .replace(/[\s.]*(\u2026|\.\.\.)$/, "...")
    .trim();
  return text || null;
}

// Same name is a match. "Kaleen C." or a different first name in the same
// family is only a maybe, for Ryan to check.
export function matchReviewer(reviewer: string, customers: NamedCustomer[]): ReviewMatch {
  const name = clean(reviewer);
  const exact = customers.filter((customer) => clean(customer.name) === name);
  if (exact.length > 0) return { reviewer, customers: exact, exact: exact.length === 1 };

  const words = name.split(" ");
  const first = words[0];
  const last = words.length > 1 ? words[words.length - 1] : "";
  if (!last) return { reviewer, customers: [], exact: false };

  const maybe = customers.filter((customer) => {
    const parts = clean(customer.name).split(" ");
    if (parts.length < 2) return false;
    const theirLast = parts[parts.length - 1];
    if (last.length === 1) return parts[0] === first && theirLast.startsWith(last);
    return theirLast === last;
  });
  return { reviewer, customers: maybe.length <= 4 ? maybe : [], exact: false };
}

// --- Reviews on a city's page ---

const LONG_ENOUGH = 60;

// The fullest ones first, with those under our old name after the rest.
export function pickCityReviews<R extends { text: string }>(reviews: R[], count: number): R[] {
  const oldName = (review: R) => (/golden\s+turf/i.test(review.text) ? 1 : 0);
  return reviews
    .filter((review) => review.text.length >= LONG_ENOUGH)
    .sort((a, b) => oldName(a) - oldName(b) || b.text.length - a.text.length)
    .slice(0, count);
}
