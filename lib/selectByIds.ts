// Looks rows up by a long list of ids. A single .in() with hundreds of
// ids makes the request URL too long and it fails (silently, if the
// caller doesn't check), and any one request is capped at 1000 rows.
// Ids go in batches of 100, a few batches at a time, and each batch is
// paged. `refine` adds more filters (dates, not-null) to every request.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { inBatches } from "@/lib/inBatches";

const ID_BATCH = 100;
const AT_ONCE = 6;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the builder's type depends on the table and columns, which are plain strings here
type Query = any;

export async function selectByIds<T>(
  table: string,
  columns: string,
  idColumn: string,
  ids: string[],
  refine: (query: Query) => Query = (query) => query
): Promise<{ rows: T[]; error: string | null }> {
  const unique = Array.from(new Set(ids.filter(Boolean)));

  async function loadBatch(batch: string[]): Promise<{ rows: T[]; error: string | null }> {
    const { data, error } = await fetchAllRows<T>((from, to) =>
      refine(supabaseServer.from(table).select(columns).in(idColumn, batch))
        .order(idColumn)
        .range(from, to)
    );
    return { rows: data, error: error?.message ?? null };
  }

  const results = await inBatches(unique, ID_BATCH, AT_ONCE, loadBatch);
  return {
    rows: results.flatMap((r) => r.rows),
    error: results.find((r) => r.error)?.error ?? null,
  };
}
