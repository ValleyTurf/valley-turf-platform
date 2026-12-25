// Every customer, in name order, for pickers and reports. Read in pages:
// one request stops at 1000 rows even with a bigger .limit(), which left
// the end of the alphabet out of New Quote and New Job (2026-12-25).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";

export function fetchAllCustomers<T>(columns: string) {
  return fetchAllRows<T>(
    (from, to) =>
      supabaseServer
        .from("customers")
        .select(columns)
        .order("full_name", { ascending: true })
        .order("jobber_client_id")
        .range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>
  );
}
