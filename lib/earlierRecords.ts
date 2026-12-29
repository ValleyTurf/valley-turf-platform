// What was on each invoice and quote from before this app (migration 168).
// Read only: nothing adds to them any more.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export type EarlierRecord = {
  id: string;
  number: string;
  title: string | null;
  status: string | null;
  items: { name: string; price: number }[];
  total: number | string;
  discount: number | string;
  notes: string | null;
  turf_size: string | null;
  sent_on: string | null;
  closed_on: string | null;
};

// Newest first.
export async function loadEarlierRecords(clientId: string, kind: "invoice" | "quote"): Promise<EarlierRecord[]> {
  const { data, error } = await supabaseServer
    .from("jobber_records")
    .select("id, number, title, status, items, total, discount, notes, turf_size, sent_on, closed_on")
    .eq("jobber_client_id", clientId)
    .eq("kind", kind)
    .order("sent_on", { ascending: false, nullsFirst: false })
    .limit(200);
  return error ? [] : (data as EarlierRecord[]);
}
