"use server";

import { requireManager } from "@/lib/currentUser";
import { lookUpPlaces, ourPlaceId, type PlaceName } from "@/lib/mapRankings";

const MOST = 8;

// Ratings and review counts, ours included, most reviews first. Straight
// from Google each time: its rules don't allow saving other companies'.
export async function compareReviews(placeIds: string[]): Promise<{ places: (PlaceName & { us: boolean })[] }> {
  await requireManager();
  const us = ourPlaceId();
  const ids = placeIds.filter((id) => typeof id === "string" && /^[\w-]{10,200}$/.test(id) && id !== us).slice(0, MOST);
  const places = await lookUpPlaces([us, ...ids]);
  return {
    places: places
      .map((p) => ({ ...p, us: p.placeId === us }))
      .sort((a, b) => (b.reviews ?? 0) - (a.reviews ?? 0)),
  };
}
