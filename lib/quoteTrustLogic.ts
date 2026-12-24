// Picks what the public quote page shows from our website photos: the
// customer's own city first, anywhere else only if that comes up short.
export function nearbyFirst<T extends { city: string | null }>(
  items: T[],
  city: string | null,
  limit: number
): { items: T[]; allInCity: boolean } {
  const key = (value: string | null) => value?.trim().toLowerCase() ?? "";
  const wanted = key(city);
  const local = wanted ? items.filter((i) => key(i.city) === wanted) : [];
  const picked = local.length >= limit ? local : [...local, ...items.filter((i) => !local.includes(i))];
  const chosen = picked.slice(0, limit);
  return { items: chosen, allInCity: chosen.length > 0 && chosen.every((i) => local.includes(i)) };
}
