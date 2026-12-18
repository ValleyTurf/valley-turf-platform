// Looks rows up by a long list of ids. A single .in() with hundreds of
// ids makes the request URL too long and it fails (silently, if the
// caller doesn't check), and any one request is capped at 1000 rows.
// Ids go in batches of 100 and each batch is paged.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

const ID_BATCH = 100;
const ROW_PAGE = 1000;

export async function selectByIds<T>(
  table: string,
  columns: string,
  idColumn: string,
  ids: string[]
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  const unique = Array.from(new Set(ids.filter(Boolean)));

  for (let i = 0; i < unique.length; i += ID_BATCH) {
    const batch = unique.slice(i, i + ID_BATCH);

    for (let from = 0; ; from += ROW_PAGE) {
      const { data, error } = await supabaseServer
        .from(table)
        .select(columns)
        .in(idColumn, batch)
        .range(from, from + ROW_PAGE - 1);

      if (error) return { rows, error: error.message };

      const page = (data ?? []) as T[];
      rows.push(...page);
      if (page.length < ROW_PAGE) break;
    }
  }

  return { rows, error: null };
}
