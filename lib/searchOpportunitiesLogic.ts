// "Easiest wins" on Google (Ryan, 2026-12-22): takes the raw Search
// Console rows, adds up searches that mean the same thing ("turf cleaners
// peoria", "artificial grass cleaning peoria az"), and says which are worth
// working on, which page to work on, and whether each is moving up or
// down. Pure, no server imports. Same data as the searches list, but it
// answers "what should I fix next" instead of "where am I".
import { PAGE_AREAS, SERVICE_AREAS } from "@/app/site/serviceAreas";

export type QueryRow = { key: string; clicks: number; impressions: number; position: number };
export type QueryPageRow = { query: string; page: string; impressions: number; position: number };

export type OpportunityKind = "page-one" | "page-two" | "wrong-page" | "no-city-page" | "far-back";

export type Opportunity = {
  id: string;
  search: string; // the wording people used most
  variants: number; // how many other wordings were added in
  shown: number;
  clicks: number;
  position: number;
  previousPosition: number | null; // the period before, null if not shown then
  kind: OpportunityKind;
  page: string | null; // page to work on (its current address)
  citySlug: string | null; // the city without a page, for "Not interested"
  todo: string;
  // We've rewritten the page, but these numbers still include days from
  // before that. `clearOn` is when they won't.
  updated: { on: string; clearOn: string } | null;
  score: number;
};

const FILLER = new Set([
  "artificial", "synthetic", "fake", "in", "the", "for", "of", "a", "and", "my", "to", "from",
  "az", "arizona", "service", "services", "professional", "best",
]);
const SAME: Record<string, string> = {
  grass: "turf",
  lawn: "turf",
  astroturf: "turf",
  cleaners: "cleaning",
  cleaner: "cleaning",
  clean: "cleaning",
  companies: "company",
  pee: "urine",
  dogs: "dog",
  smells: "smell",
};

// Searches Google shows the site for that aren't customers here.
const ELSEWHERE = /\b(san jose|san clemente|jacksonville|terramor|california|texas|florida|nevada|las vegas|san diego|prescott|flagstaff|tucson)\b/;
const OWN_NAME = /valley\s*turf|turf\s*revival|golden turf care/;
const ABOUT_TURF = /turf|grass|lawn|pet (odor|urine)|dog (urine|pee)/;

export function searchGroupKey(query: string): string {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SAME[w] ?? w)
    .filter((w) => !FILLER.has(w));
  return [...new Set(words)].sort().join(" ");
}

export function isUsefulSearch(query: string): boolean {
  const q = query.toLowerCase();
  return ABOUT_TURF.test(q) && !ELSEWHERE.test(q) && !OWN_NAME.test(q);
}

// Longest name first so "Sun City West" isn't read as "Sun City".
const CITIES = [...SERVICE_AREAS].sort((a, b) => b.name.length - a.name.length);
export function cityInSearch(query: string) {
  const q = ` ${query.toLowerCase()} `;
  return CITIES.find((c) => q.includes(` ${c.name.toLowerCase()} `)) ?? null;
}

// Retired pages still show in Google for a while; this is where they
// redirect now, so the to-do points at a page that exists.
export function currentPage(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "services" && parts.length > 2) return `/services/${parts[1]}`;
  if (parts[0] === "service-areas" && parts[1] && !PAGE_AREAS.some((a) => a.slug === parts[1])) return "/service-areas";
  return parts.length ? `/${parts.join("/")}` : "/";
}

function weightedPosition(rows: { position: number; impressions: number }[]): number {
  const shown = rows.reduce((t, r) => t + r.impressions, 0);
  return shown ? rows.reduce((t, r) => t + r.position * r.impressions, 0) / shown : 0;
}

// How close a place is to paying off. Moving from 11 to 9 brings visitors;
// moving from 60 to 50 brings none.
function closeness(position: number): number {
  if (position <= 10.5) return 1;
  if (position <= 20.5) return 0.7;
  if (position <= 35) return 0.25;
  return 0.1;
}

export function findOpportunities(
  queries: QueryRow[],
  pairs: QueryPageRow[],
  previous: QueryRow[],
  limit = 20,
  // When each page was last rewritten, and the dates these rows cover.
  worked: { updates: Record<string, string>; startDate: string; days: number } | null = null,
  // Cities Ryan doesn't want a page for (skipped_search_cities).
  skippedCities: ReadonlySet<string> = new Set()
): Opportunity[] {
  const updatedFor = (page: string | null): Opportunity["updated"] => {
    const on = page && worked ? worked.updates[page] : undefined;
    if (!on || !worked || on <= worked.startDate) return null;
    // Google's numbers run about two days behind.
    const clear = new Date(Date.parse(`${on}T00:00:00Z`) + (worked.days + 2) * 86_400_000);
    return { on, clearOn: clear.toISOString().slice(0, 10) };
  };

  const groups = new Map<string, QueryRow[]>();
  for (const row of queries) {
    if (!isUsefulSearch(row.key)) continue;
    const key = searchGroupKey(row.key);
    if (key) groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const before = new Map<string, QueryRow[]>();
  for (const row of previous) {
    const key = searchGroupKey(row.key);
    if (groups.has(key)) before.set(key, [...(before.get(key) ?? []), row]);
  }

  // Which page Google shows most for each group.
  const pageShown = new Map<string, Map<string, number>>();
  for (const pair of pairs) {
    const key = searchGroupKey(pair.query);
    if (!groups.has(key)) continue;
    const pages = pageShown.get(key) ?? new Map<string, number>();
    const page = currentPage(pair.page);
    pages.set(page, (pages.get(page) ?? 0) + pair.impressions);
    pageShown.set(key, pages);
  }

  const out: Opportunity[] = [];
  for (const [key, rows] of groups) {
    const shown = rows.reduce((t, r) => t + r.impressions, 0);
    const clicks = rows.reduce((t, r) => t + r.clicks, 0);
    const position = weightedPosition(rows);
    // A handful of views is noise, and the top 3 is already won.
    if (shown < 5 || position <= 3) continue;

    const search = [...rows].sort((a, b) => b.impressions - a.impressions)[0].key;
    const page = [...(pageShown.get(key) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const city = cityInSearch(search);
    const cityPage = city?.hasPage ? `/service-areas/${city.slug}` : null;
    if (city && !cityPage && skippedCities.has(city.slug)) continue;

    let kind: OpportunityKind;
    let target: string | null = page;
    let todo: string;
    if (city && !cityPage) {
      kind = "no-city-page";
      target = null;
      todo = `There's no ${city.name} page. Worth adding one if you want more work there.`;
    } else if (city && cityPage && page && page !== cityPage) {
      kind = "wrong-page";
      target = cityPage;
      todo = `Google shows ${page === "/" ? "the homepage" : page} instead of the ${city.name} page. Use this wording on the ${city.name} page and link to it from there.`;
    } else if (position <= 10.5) {
      kind = "page-one";
      todo = "On page 1, near the bottom. Put this wording in the page's title and description so more people click.";
    } else if (position <= 20.5) {
      kind = "page-two";
      todo = "On page 2, close to page 1. Add a section that uses this wording and answers it, and link to the page from the homepage.";
    } else {
      kind = "far-back";
      todo = "Far back. Needs a fuller page: photos from real jobs, reviews, and links from your other pages.";
    }

    const earlier = before.get(key) ?? [];
    const earlierShown = earlier.reduce((t, r) => t + r.impressions, 0);
    out.push({
      id: key,
      search,
      variants: rows.length - 1,
      shown,
      clicks,
      position,
      previousPosition: earlierShown >= 3 ? weightedPosition(earlier) : null,
      kind,
      page: target,
      citySlug: kind === "no-city-page" ? (city?.slug ?? null) : null,
      todo,
      updated: updatedFor(target),
      score: shown * closeness(position),
    });
  }

  // Still to do first, then the ones waiting on Google.
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .sort((a, b) => Number(a.updated !== null) - Number(b.updated !== null));
}
