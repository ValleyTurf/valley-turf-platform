// Pure math for the yard measuring tool (no map, no database).
// A yard is outlined by clicking its corners on a satellite map; this turns
// those corner points into square feet and into the size range quotes use.
import { TURF_SIZE_RANGES } from "@/lib/servicePricing";

export type LatLng = { lat: number; lng: number };

const SQ_FT_PER_SQ_M = 10.763910416709722;
const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LNG_AT_EQUATOR = 111_320;

// Area of one outlined shape. Points are projected to flat meters around
// the shape's own center, which is accurate to well under 1% at yard scale.
export function polygonAreaSqFt(points: LatLng[]): number {
  if (points.length < 3) return 0;

  const lat0 = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
  const lng0 = points.reduce((sum, p) => sum + p.lng, 0) / points.length;
  const metersPerDegreeLng = METERS_PER_DEGREE_LNG_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180);

  const xy = points.map((p) => ({
    x: (p.lng - lng0) * metersPerDegreeLng,
    y: (p.lat - lat0) * METERS_PER_DEGREE_LAT,
  }));

  let twiceArea = 0;
  for (let i = 0; i < xy.length; i += 1) {
    const a = xy[i];
    const b = xy[(i + 1) % xy.length];
    twiceArea += a.x * b.y - b.x * a.y;
  }

  return (Math.abs(twiceArea) / 2) * SQ_FT_PER_SQ_M;
}

// Total of several outlined areas (front yard, back yard, side strip...).
// An area marked as a "cut-out" (patio, pool, planter) is subtracted.
export function totalSqFt(areas: Array<{ points: LatLng[]; cutOut?: boolean }>): number {
  const total = areas.reduce((sum, area) => {
    const size = polygonAreaSqFt(area.points);
    return sum + (area.cutOut ? -size : size);
  }, 0);

  return Math.max(0, Math.round(total));
}

// The size range string quotes and pricing use, e.g. 842 -> "750-1000".
export function rangeForSqFt(sqft: number): string {
  if (!Number.isFinite(sqft) || sqft < 300) return TURF_SIZE_RANGES[0];

  for (const range of TURF_SIZE_RANGES) {
    const match = /^(\d+)-(\d+)$/.exec(range);
    if (match && sqft <= Number(match[2])) return range;
  }

  return TURF_SIZE_RANGES[TURF_SIZE_RANGES.length - 1];
}
