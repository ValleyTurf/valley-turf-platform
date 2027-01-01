// Supabase returns at most 1000 rows per request, silently. Any list that
// can grow past that (a year of bank-fed expenses, for example) has to be
// read in pages or its oldest rows just disappear. Pass a function that
// builds the query for one page; it must have a stable order (end with
// .order("id")) so pages do not overlap or skip rows.
//
// Most lists fit in the first page. Once one doesn't, the next few pages are
// asked for together: a table of 5,000 visits takes two waits, not six.
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;
const AT_ONCE = 4;

export async function fetchAllRows<T>(
  buildPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];

  for (let page = 0; page < MAX_PAGES; ) {
    const count = Math.min(page === 0 ? 1 : AT_ONCE, MAX_PAGES - page);
    const batch = await Promise.all(
      Array.from({ length: count }, (_, i) => buildPage((page + i) * PAGE_SIZE, (page + i + 1) * PAGE_SIZE - 1))
    );

    for (const { data, error } of batch) {
      if (error) return { data: rows, error };
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) return { data: rows, error: null };
    }
    page += count;
  }

  return { data: rows, error: null };
}
