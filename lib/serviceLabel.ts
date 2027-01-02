// Jobs and visits are titled with just the service (lib/serviceTitles.ts),
// and that stays whole: "Initial Full Cleaning - Large section" isn't "Large
// section". A title with a customer in front, the way they were before
// January 2027, loses it: "Ray - Full - Monthly" is "Full - Monthly".
const SERVICE = /\b(clean(ing)?|(re)?spray|maintenance|treatment|(bi-?|semi-?|tri-?)?(weekly|monthly|annual)|quarterly)\b/i;

export function serviceLabel(title: string | null): string | null {
  const text = (title ?? "").trim();
  const dash = text.indexOf(" - ");
  if (dash === -1 || SERVICE.test(text.slice(0, dash))) return text || null;
  return text.slice(dash + 3).trim() || text;
}
