"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";
import { SERVICE_AREAS } from "@/app/site/serviceAreas";

// "Not interested" on an Easiest wins city, and undoing it.
export async function setCitySkipped(slug: string, skipped: boolean): Promise<{ error: string | null }> {
  await requireManager();
  if (!SERVICE_AREAS.some((area) => area.slug === slug)) return { error: "That city isn't on the list." };

  const { error } = skipped
    ? await supabaseServer.from("skipped_search_cities").upsert({ city_slug: slug }, { onConflict: "city_slug" })
    : await supabaseServer.from("skipped_search_cities").delete().eq("city_slug", slug);
  if (error) return { error: "Couldn't save. Run migration 161 in Supabase first, then try again." };

  revalidatePath("/reports/website");
  return { error: null };
}
