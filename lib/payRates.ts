// Everyone's earlier hourly rates, so hours from before a raise keep the
// rate they were worked at (lib/laborRateHistory.ts).
import "server-only";
import type { PastRate } from "@/lib/laborRateHistory";
import { supabaseServer } from "@/lib/supabase-server";

export async function getPastRates(): Promise<Map<string, PastRate[]>> {
  const { data, error } = await supabaseServer
    .from("materials")
    .select("user_id, unit_cost, end_date")
    .eq("unit_label", "hour")
    .not("user_id", "is", null)
    .not("end_date", "is", null);
  if (error) throw new Error(`Couldn't load earlier pay rates: ${error.message}`);

  const byUser = new Map<string, PastRate[]>();
  for (const row of (data ?? []) as { user_id: string; unit_cost: number | string; end_date: string }[]) {
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), { rate: Number(row.unit_cost), end_date: row.end_date }]);
  }
  return byUser;
}
