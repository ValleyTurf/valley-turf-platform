// "The typical Phoenix lawn we clean has 500 to 1,000 square feet of
// turf" on the marketing site's city pages. Uses the middle half of the
// homes serviced in a city, so one huge or tiny yard doesn't skew it.
// Pure, no server imports.
export type TurfSizeRow = { turf_size_sqft: number | string | null; turf_size_range: string | null };

// Fewer known sizes than this isn't "typical" of anything.
export const MIN_KNOWN_SIZES = 8;

function bounds(row: TurfSizeRow): { low: number; high: number } | null {
  const range = /^(\d+)-(\d+)$/.exec((row.turf_size_range ?? "").trim());
  const exact = Number(row.turf_size_sqft ?? 0);
  if (exact > 0) return { low: Math.floor(exact / 50) * 50, high: Math.ceil(exact / 50) * 50 };
  if (range) return { low: Number(range[1]), high: Number(range[2]) };
  return null; // "<300" and ">3000" have only one end
}

export function typicalTurf(rows: TurfSizeRow[]): { low: number; high: number } | null {
  const known = rows.map(bounds).filter((b): b is { low: number; high: number } => b !== null);
  if (known.length < MIN_KNOWN_SIZES) return null;
  known.sort((a, b) => a.low + a.high - (b.low + b.high));
  const low = known[Math.floor((known.length - 1) * 0.25)].low;
  const high = known[Math.ceil((known.length - 1) * 0.75)].high;
  return low > 0 && high > low ? { low, high } : null;
}
