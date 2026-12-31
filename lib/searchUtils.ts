// Shared by every page/route that drops a raw user-typed search term into
// a PostgREST `.or()` filter string (Customers, Job Costs, Quotes,
// Invoices, and the /api/customers/search typeahead) -- was copy-pasted
// identically into each of those before this file existed. One copy now,
// so a future fix (or a new search surface) doesn't have to remember to
// touch N places.
//
// PostgREST's `.or()` takes a comma-separated list of "column.op.value"
// clauses, and value itself can contain ilike wildcards (%, _) or
// characters that would otherwise be parsed as clause syntax (`,`, `(`,
// `)`) -- all of those need escaping so a search term containing them is
// treated as a literal substring, not filter syntax or an unintended
// wildcard.
export function escapeSearchValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .replace(/,/g, "\\,")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

// Search patterns for a phone number typed any way: "4805550123" has to
// find "(480) 555-0123". Nothing for a search that isn't a number. The
// underscores stand for the ") " and "-" between the parts.
export function phonePatterns(search: string): string[] {
  if (/[^\d\s().+-]/.test(search)) return [];
  const all = search.replace(/\D/g, "");
  const digits = all.length === 11 && all.startsWith("1") ? all.slice(1) : all;
  if (digits.length < 3 || digits.length > 10) return [];
  const patterns = [`%${digits}%`];
  if (digits.length > 3) {
    const [area, exchange, line] = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)];
    // All ten digits are enough to match however it was saved.
    patterns.push(digits.length === 10 ? `%${area}%${exchange}%${line}%` : `%${area}__${exchange}${line ? `_${line}` : ""}%`);
    // Typed without the area code: 555-0123.
    if (digits.length <= 7) patterns.push(`%${digits.slice(0, 3)}_${digits.slice(3)}%`);
  }
  return patterns;
}

const DIRECTIONS: Record<string, string> = { n: "n", north: "n", s: "s", south: "s", e: "e", east: "e", w: "w", west: "w" };
const STREET_WORDS = new Set("st street dr drive ln lane ave avenue rd road ct court cir circle way blvd boulevard pl place ter terrace trl trail pkwy parkway loop".split(" "));

// Search pattern for a street address however it was saved: "1234 e main st"
// and "1234 main" both find "1234 East Main Street". Anything after a comma
// (the city) is ignored. Null for a search too short to be a street.
export function addressPattern(search: string): string | null {
  const words = search.split(",")[0].toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const street = words.filter((word) => !STREET_WORDS.has(word));
  const parts = (street.some((word) => !(word in DIRECTIONS)) ? street : words).map((word) => DIRECTIONS[word] ?? word);
  if (parts.join("").length < 4) return null;
  return `${/^\d/.test(parts[0]) ? "" : "%"}${parts.join("%")}%`;
}
