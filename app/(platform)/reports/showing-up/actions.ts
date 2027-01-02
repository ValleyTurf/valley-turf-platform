"use server";

import { revalidatePath } from "next/cache";
import { requireCan } from "@/lib/access";
import { findCompanies, listWatched, lookUpPlaces, ourPlaceId, type PlaceName } from "@/lib/mapRankings";
import { MOST_COMPARED, MOST_WATCHED } from "@/lib/showingUpLogic";
import { supabaseServer } from "@/lib/supabase-server";

const PAGE = "/reports/showing-up";
const RUN_SQL = "Run migration 165 in Supabase first, then try again.";

const isPlaceId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{10,200}$/.test(id);

// Ratings and review counts, ours included, most reviews first. Straight
// from Google each time: its rules don't allow saving other companies'.
export async function compareReviews(placeIds: string[]): Promise<PlaceName[]> {
  await requireCan("website");
  const us = ourPlaceId();
  const ids = placeIds.filter((id) => isPlaceId(id) && id !== us).slice(0, MOST_COMPARED);
  return lookUpPlaces([us, ...ids]);
}

export async function searchCompanies(raw: string): Promise<{ error: string | null; found: PlaceName[] }> {
  await requireCan("website");
  const name = String(raw).replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 3) return { error: "Type at least 3 letters.", found: [] };
  try {
    const found = await findCompanies(name);
    return { error: found.length ? null : "Google didn't find a company by that name.", found };
  } catch {
    return { error: "Google didn't answer. Try again in a minute.", found: [] };
  }
}

// `typed` is what was searched for. Google's own name isn't ours to keep.
export async function watchCompany(placeId: string, typed: string): Promise<{ error: string | null }> {
  await requireCan("website");
  if (!isPlaceId(placeId)) return { error: "That company can't be added." };
  const watched = await listWatched();
  if (!watched) return { error: RUN_SQL };
  if (watched.length >= MOST_WATCHED && !watched.includes(placeId)) {
    return { error: `${MOST_WATCHED} companies is the most. Remove one first.` };
  }
  const { error } = await supabaseServer
    .from("watched_companies")
    .upsert({ place_id: placeId, added_as: String(typed).trim().slice(0, 80) }, { onConflict: "place_id" });
  if (error) return { error: error.message };
  revalidatePath(PAGE);
  return { error: null };
}

export async function unwatchCompany(placeId: string): Promise<{ error: string | null }> {
  await requireCan("website");
  const { error } = await supabaseServer.from("watched_companies").delete().eq("place_id", placeId);
  if (error) return { error: error.message };
  revalidatePath(PAGE);
  return { error: null };
}
