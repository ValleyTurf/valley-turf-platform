// Jobs and visits are titled "{Customer} - {Service}", and the service can
// have dashes of its own: "Ray - Full - Monthly" is "Full - Monthly". Some
// have no customer in front ("Full Cleaning - Returning"); those stay whole,
// or they'd read "Returning", on an invoice too.
const SERVICE = /\b(clean(ing)?|maintenance|treatment|(bi-?|semi-?)?(weekly|monthly|annual)|quarterly)\b/i;

export function serviceLabel(title: string | null): string | null {
  const text = (title ?? "").trim();
  const dash = text.indexOf(" - ");
  if (dash === -1 || SERVICE.test(text.slice(0, dash))) return text || null;
  return text.slice(dash + 3).trim() || text;
}
