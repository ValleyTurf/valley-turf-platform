// Vacation holds (migration 140): plain reads, no imports from the job
// code, so lib/nativeJobs.ts's visit generator can use them. Every read
// tolerates the table not existing yet.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import type { HoldWindow } from "@/lib/vacationHoldLogic";

export type CustomerHold = HoldWindow & {
  id: string;
  clientId: string;
  reason: string | null;
  visitsRemoved: number;
  createdByName: string | null;
  createdAt: string;
};

type HoldRow = {
  id: string;
  jobber_client_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  visits_removed: number | null;
  created_by_name: string | null;
  created_at: string;
};

function toHold(row: HoldRow): CustomerHold {
  return {
    id: row.id,
    clientId: row.jobber_client_id,
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason,
    visitsRemoved: row.visits_removed ?? 0,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
  };
}

const HOLD_COLUMNS =
  "id, jobber_client_id, start_date, end_date, reason, visits_removed, created_by_name, created_at";

// Holds that end on or after `fromDate`, by customer. Pass clientIds to
// narrow it; omit for every customer.
export async function fetchHoldsByClient(
  fromDate: string,
  clientIds?: string[]
): Promise<Map<string, CustomerHold[]>> {
  const map = new Map<string, CustomerHold[]>();
  const ids = clientIds ? Array.from(new Set(clientIds.filter(Boolean))) : null;
  if (ids && ids.length === 0) return map;

  const chunks = ids ? Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200)) : [null];

  for (const chunk of chunks) {
    let query = supabaseServer
      .from("customer_holds")
      .select(HOLD_COLUMNS)
      .gte("end_date", fromDate)
      .order("start_date", { ascending: true })
      .limit(1000);

    if (chunk) query = query.in("jobber_client_id", chunk);

    const { data, error } = await query;
    if (error) return map;

    for (const row of (data ?? []) as HoldRow[]) {
      const list = map.get(row.jobber_client_id) ?? [];
      list.push(toHold(row));
      map.set(row.jobber_client_id, list);
    }
  }

  return map;
}

export async function fetchHold(id: string): Promise<CustomerHold | null> {
  const { data, error } = await supabaseServer
    .from("customer_holds")
    .select(HOLD_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return toHold(data as HoldRow);
}
