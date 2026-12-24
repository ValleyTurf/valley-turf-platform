// When a page was last rewritten to do better on Google. Website & Speed >
// Easiest wins reads this, so it stops telling us to fix a page we just
// fixed while Google's numbers catch up. Add a line when a page gets real
// new wording (not for small edits).
const CITIES_2026_12_23 = [
  "phoenix", "mesa", "chandler", "queen-creek", "gilbert", "scottsdale", "paradise-valley",
  "tempe", "apache-junction", "maricopa", "san-tan-valley",
];

export const PAGE_UPDATES: Record<string, string> = {
  ...Object.fromEntries(CITIES_2026_12_23.map((slug) => [`/service-areas/${slug}`, "2026-12-23"])),
  "/services/turf-cleaning": "2026-12-23",
  "/services/pet-odor-removal": "2026-12-23",
  "/turf-care-guide/phoenix-artificial-turf-maintenance-guide": "2026-12-23",
  "/turf-care-guide/artificial-turf-infill-when-to-add-more": "2026-12-23",
  "/commercial-turf-cleaning": "2026-12-23",
};
