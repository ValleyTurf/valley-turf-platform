// How every customer message starts. People get their first name;
// businesses and HOAs get "Hello," (Hampton Villas used to be greeted as
// "Hi Hampton,"). Pure, so it's tested.

// Words that only show up in the name of a business or community. Left out
// on purpose: ones that are also people's names (Park, Church, Homes, Club).
const BUSINESS_WORDS =
  /\b(hoa|llc|l\.l\.c|inc|corp|corporation|company|villas?|cove|apartments?|condos?|condominiums?|townhomes?|townhouses?|estates|properties|property|management|mgmt|association|assoc|community|preschool|school|academy|daycare|resort|hotel|realty|rentals?|group|plaza|landscaping|turf|construction|builders|enterprises|holdings|partners|services|restaurant|brewery|clinic|kennels?|rescue|office)\b/i;

export function isBusinessName(name: string | null | undefined): boolean {
  return BUSINESS_WORDS.test(name ?? "");
}

// null when there's no name to use: nothing on file, or a business.
export function firstNameToUse(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0];
  if (!first || isBusinessName(name)) return null;
  return first === first.toLowerCase() ? first[0].toUpperCase() + first.slice(1) : first;
}

// "Hi Jamie," / "Hello," / "Hi there,"
export function greetingFor(name: string | null | undefined): string {
  const first = firstNameToUse(name);
  if (first) return `Hi ${first},`;
  return isBusinessName(name) ? "Hello," : "Hi there,";
}
