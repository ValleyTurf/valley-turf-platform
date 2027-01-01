// Counts for the Customer Map: what each kind of dot is, which zip code or
// city it belongs to, and the By Area table under the map. Pure, unit-tested.
import { haversineMiles } from "@/lib/geoDistance";

export const MAP_KINDS = [
  { key: "current", label: "Current", color: "#16a34a" },
  { key: "recent", label: "Recent", color: "#f59e0b" },
  { key: "past", label: "Past", color: "#6b7280" },
  { key: "no_service", label: "No Service", color: "#c9c3b3" },
  { key: "door_hanger", label: "Door Hangers", color: "#9333ea" },
  { key: "lead", label: "Moved to Lead", color: "#2563eb" },
] as const;

export type MapKind = (typeof MAP_KINDS)[number]["key"];
export type KindCounts = Record<MapKind, number>;
export type AreaMode = "zip" | "city";
export type Place = { zip: string | null; city: string | null };
export type AreaDot = Place & { kind: MapKind };
export type AreaRow = { key: string; label: string; note: string | null; counts: KindCounts; customers: number };
export type AreaSort = MapKind | "area" | "customers";

// Dots with no zip or city saved still get a row, so the table adds up to
// the counts at the top.
export const NO_AREA = "none";

export function areaKey(place: Place, mode: AreaMode): string {
  return (mode === "zip" ? place.zip : place.city) ?? NO_AREA;
}

export function countKinds(dots: { kind: MapKind }[]): KindCounts {
  const counts: KindCounts = { current: 0, recent: 0, past: 0, no_service: 0, door_hanger: 0, lead: 0 };
  for (const dot of dots) counts[dot.kind] += 1;
  return counts;
}

export function customerTotal(counts: KindCounts): number {
  return counts.current + counts.recent + counts.past + counts.no_service;
}

export function buildAreaRows(dots: AreaDot[], mode: AreaMode, sort: AreaSort): AreaRow[] {
  const groups = new Map<string, AreaDot[]>();
  for (const dot of dots) {
    const key = areaKey(dot, mode);
    const group = groups.get(key);
    if (group) group.push(dot);
    else groups.set(key, [dot]);
  }

  const rows = Array.from(groups, ([key, group]): AreaRow => {
    const counts = countKinds(group);
    const label = key !== NO_AREA ? key : mode === "zip" ? "No Zip Code" : "No City";
    return { key, label, note: mode === "zip" && key !== NO_AREA ? mostCommonCity(group) : null, counts, customers: customerTotal(counts) };
  });

  const amount = (row: AreaRow) => (sort === "area" ? 0 : sort === "customers" ? row.customers : row.counts[sort]);
  return rows.sort(
    (a, b) =>
      Number(a.key === NO_AREA) - Number(b.key === NO_AREA) ||
      amount(b) - amount(a) ||
      (sort === "area" ? 0 : b.customers - a.customers) ||
      a.label.localeCompare(b.label),
  );
}

function mostCommonCity(dots: Place[]): string | null {
  const tally = new Map<string, number>();
  for (const { city } of dots) if (city) tally.set(city, (tally.get(city) ?? 0) + 1);
  let best: string | null = null;
  for (const [city, count] of tally) if (!best || count > tally.get(best)!) best = city;
  return best;
}

// A dropped pin has no address, so it counts toward the zip code and city of
// the closest customer that has both.
export function placeOfClosest(
  point: { latitude: number; longitude: number },
  customers: (Place & { latitude: number; longitude: number })[],
): Place {
  let best: Place = { zip: null, city: null };
  let bestDistance = Infinity;
  for (const customer of customers) {
    if (!customer.zip || !customer.city) continue;
    const distance = haversineMiles(point.latitude, point.longitude, customer.latitude, customer.longitude);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { zip: customer.zip, city: customer.city };
    }
  }
  return best;
}
