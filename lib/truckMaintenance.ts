import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import type { TruckServiceEntry } from "@/lib/truckMaintenanceLogic";

export async function loadTruckServiceLog(): Promise<TruckServiceEntry[]> {
  const { data, error } = await supabaseServer
    .from("truck_service_log")
    .select(
      "id, service_date, odometer_miles, service_type, vendor, cost, notes, next_due_miles, next_due_date, created_at"
    )
    .order("service_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load the truck log: ${error.message}`);

  return ((data ?? []) as TruckServiceEntry[]).map((e) => ({
    ...e,
    cost: e.cost !== null ? Number(e.cost) : null,
  }));
}
