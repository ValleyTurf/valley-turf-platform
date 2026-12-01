// Supabase returns at most 1000 rows per request, silently. Any list that
// can grow past that (a year of bank-fed expenses, for example) has to be
// read in pages or its oldest rows just disappear. Pass a function that
// builds the query for one page; it must have a stable order (end with
// .order("id")) so pages do not overlap or skip rows.
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

export async function fetchAllRows<T>(
  buildPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await buildPage(from, from + PAGE_SIZE - 1);

    if (error) return { data: rows, error };

    const batch = data ?? [];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) break;
  }

  return { data: rows, error: null };
}
