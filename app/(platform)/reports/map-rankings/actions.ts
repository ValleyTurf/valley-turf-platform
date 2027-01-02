"use server";

import { revalidatePath } from "next/cache";
import { requireCan } from "@/lib/access";
import { supabaseServer } from "@/lib/supabase-server";
import { listRankPhrases, lookUpPlaces, runMapScan, type PlaceName } from "@/lib/mapRankings";
import { cityInPhrase, cleanPhrase, isAreaKey, MAX_PHRASES, TOP_KEPT } from "@/lib/mapRankingsLogic";

const PAGE = "/reports/map-rankings";
const RUN_SQL = "Run migration 163 in Supabase first, then try again.";

// One search over one view, about 10 to 20 seconds. The page calls it once
// for each.
export async function scanMap(phrase: string, area: string): Promise<{ error: string | null }> {
  await requireCan("website");
  const phrases = await listRankPhrases();
  if (!phrases) return { error: RUN_SQL };
  if (!isAreaKey(area) || !phrases.includes(phrase)) return { error: "That search isn't on the list anymore." };
  try {
    await runMapScan(phrase, area);
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export async function addPhrase(raw: string): Promise<{ error: string | null; phrase?: string }> {
  await requireCan("website");
  const phrase = cleanPhrase(raw);
  if (!phrase) return { error: "Type 3 to 60 letters." };
  const city = cityInPhrase(phrase);
  if (city) return { error: `Leave out ${city}: each dot already searches from its own spot.` };
  const phrases = await listRankPhrases();
  if (!phrases) return { error: RUN_SQL };
  if (phrases.length >= MAX_PHRASES && !phrases.includes(phrase)) {
    return { error: `${MAX_PHRASES} searches is the most. Remove one first.` };
  }
  const { error } = await supabaseServer.from("map_rank_phrases").upsert({ phrase }, { onConflict: "phrase" });
  if (error) return { error: error.message };
  revalidatePath(PAGE);
  return { error: null, phrase };
}

// Its old scans are kept, and come back if the search is added again.
export async function removePhrase(phrase: string): Promise<{ error: string | null }> {
  await requireCan("website");
  const { error } = await supabaseServer.from("map_rank_phrases").delete().eq("phrase", phrase);
  if (error) return { error: error.message };
  revalidatePath(PAGE);
  return { error: null };
}

export async function namePlaces(placeIds: string[]): Promise<PlaceName[]> {
  await requireCan("website");
  const ids = placeIds.filter((id) => typeof id === "string" && /^[\w-]{10,200}$/.test(id)).slice(0, TOP_KEPT);
  return lookUpPlaces(ids);
}
