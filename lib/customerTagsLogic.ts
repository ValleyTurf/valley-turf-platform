// Pure helpers for customer tags (migration 139). No server imports, so
// client components use them too.

export const SUGGESTED_TAGS = ["Dog in yard", "HOA", "Snowbird", "VIP", "Call before arriving", "Gate code needed"];
export const MAX_TAG_LENGTH = 30;
export const MAX_TAGS = 12;

export function cleanTag(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const tag = raw.replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH).trim();
  return tag || null;
}

// Cleaned, without repeats (ignoring case; the first spelling wins), capped.
export function cleanTags(list: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const tag = cleanTag(raw);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

const PALETTE = [
  "bg-sky-100 text-sky-800",
  "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800",
  "bg-amber-100 text-amber-900",
  "bg-teal-100 text-teal-800",
  "bg-lime-100 text-lime-900",
  "bg-orange-100 text-orange-800",
  "bg-fuchsia-100 text-fuchsia-800",
];

// The same tag always gets the same color everywhere.
export function tagClass(tag: string): string {
  let hash = 0;
  for (const char of tag.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}
