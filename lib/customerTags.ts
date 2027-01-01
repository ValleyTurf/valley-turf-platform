// Customer tags (migration 139): reading and saving. Every read tolerates
// the column not existing yet, so pages keep working before the migration.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { cleanTags, SUGGESTED_TAGS } from "@/lib/customerTagsLogic";

export async function fetchTagsByClient(clientIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  const ids = Array.from(new Set(clientIds.filter(Boolean)));

  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabaseServer
      .from("customers")
      .select("jobber_client_id, tags")
      .in("jobber_client_id", ids.slice(i, i + 200));

    if (error) return map;

    for (const row of data ?? []) {
      const tags = (row.tags as string[] | null) ?? [];
      if (tags.length > 0) map.set(row.jobber_client_id as string, tags);
    }
  }

  return map;
}

// Every tag in use, most used first, plus the suggested ones not yet used.
export async function listAllTags(
  options: { includeSuggestions?: boolean } = {}
): Promise<string[]> {
  const counts = new Map<string, { tag: string; count: number }>();

  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseServer
      .from("customers")
      .select("tags")
      .not("tags", "eq", "{}")
      .order("id")
      .range(from, from + 999);

    if (error) break;

    for (const row of data ?? []) {
      for (const tag of ((row.tags as string[] | null) ?? [])) {
        const key = tag.toLowerCase();
        const entry = counts.get(key) ?? { tag, count: 0 };
        entry.count += 1;
        counts.set(key, entry);
      }
    }

    if ((data ?? []).length < 1000) break;
  }

  const used = Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .map((entry) => entry.tag);
  const usedKeys = new Set(used.map((tag) => tag.toLowerCase()));

  if (options.includeSuggestions === false) return used;

  return [...used, ...SUGGESTED_TAGS.filter((tag) => !usedKeys.has(tag.toLowerCase()))];
}

export async function saveCustomerTags(
  jobberClientId: string,
  tags: unknown[]
): Promise<{ ok: true; tags: string[] } | { ok: false; error: string }> {
  const cleaned = cleanTags(tags);

  const { error } = await supabaseServer
    .from("customers")
    .update({ tags: cleaned })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    return {
      ok: false,
      error: /tags/.test(error.message) ? "Run migration 139 in Supabase first." : error.message,
    };
  }

  return { ok: true, tags: cleaned };
}
