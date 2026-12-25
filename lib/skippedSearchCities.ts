// Cities Ryan has said no to, so Easiest wins stops suggesting a page for
// them (migration 161).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export async function listSkippedCities(): Promise<string[]> {
  const { data, error } = await supabaseServer.from("skipped_search_cities").select("city_slug").order("city_slug");
  // Migration 161 not run yet: nothing skipped.
  if (error) return [];
  return (data ?? []).map((row) => row.city_slug as string);
}
