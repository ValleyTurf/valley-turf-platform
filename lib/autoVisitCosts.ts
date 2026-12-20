// Fills in each finished visit's Fuel and Labor on Log Job Costs
// automatically (Ryan, 2026-12-20, top-10 list 13 #2):
//   - Fuel (priced per mile): the day's miles from the Truck mileage log,
//     split evenly across that day's completed visits.
//   - Labor: each employee's finished job-timer time on the visit, at
//     their Labor rate for that day.
// Only fills what's still empty -- anything entered by hand is never
// changed. Runs every morning for yesterday (after the mileage log), when
// mileage is recalculated on the Truck page, and from the "Fill from
// mileage & timers" button on Log Job Costs.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { phoenixDayBounds } from "@/lib/mileageLogic";
import { parseLaborEmployeeName } from "@/lib/laborMaterialName";
import { selectByIds } from "@/lib/selectByIds";
import {
  fuelRateOn,
  laborRatesOn,
  splitMiles,
  timerHours,
  type RateRow,
  type TimerSegment,
} from "@/lib/autoVisitCostsLogic";

export type FillResult = { visits: number; fuelFilled: number; laborFilled: number };

export async function fillVisitCostsForDate(date: string): Promise<FillResult> {
  const result: FillResult = { visits: 0, fuelFilled: 0, laborFilled: 0 };
  const { startIso, endIso } = phoenixDayBounds(date);

  const { data: visitData, error: visitError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, completed_at, visit_status")
    .gte("completed_at", startIso)
    .lt("completed_at", endIso);

  if (visitError) throw new Error(`Couldn't load visits: ${visitError.message}`);

  const visitIds = (visitData ?? [])
    .filter((v) => v.completed_at && String(v.visit_status ?? "").toUpperCase() === "COMPLETED")
    .sort((a, b) => String(a.completed_at).localeCompare(String(b.completed_at)))
    .map((v) => v.jobber_visit_id as string);

  result.visits = visitIds.length;
  if (visitIds.length === 0) return result;

  const [{ data: materialData, error: materialError }, { data: mileageRow }, usage, timers, { data: users }] =
    await Promise.all([
      supabaseServer.from("materials").select("id, name, unit_cost, start_date, end_date"),
      supabaseServer
        .from("mileage_entries")
        .select("miles, incomplete")
        .eq("trip_date", date)
        .eq("kind", "route")
        .maybeSingle(),
      selectByIds<{ jobber_visit_id: string; material_id: string; quantity_used: number | string }>(
        "visit_material_usage",
        "jobber_visit_id, material_id, quantity_used",
        "jobber_visit_id",
        visitIds
      ),
      selectByIds<TimerSegment>(
        "visit_time_logs",
        "jobber_visit_id, user_id, started_at, stopped_at",
        "jobber_visit_id",
        visitIds
      ),
      supabaseServer.from("users").select("id, name"),
    ]);

  if (materialError) throw new Error(`Couldn't load rates: ${materialError.message}`);
  if (usage.error) throw new Error(`Couldn't load saved costs: ${usage.error}`);

  const rates = (materialData ?? []) as RateRow[];
  const fuelIds = new Set(rates.filter((r) => r.name.trim().toLowerCase() === "fuel").map((r) => r.id));
  const laborIdsByName = new Map<string, Set<string>>();
  for (const r of rates) {
    const name = parseLaborEmployeeName(r.name);
    if (!name) continue;
    laborIdsByName.set(name, new Set([...(laborIdsByName.get(name) ?? []), r.id]));
  }

  const saved = new Set<string>();
  for (const row of usage.rows) {
    if (Number(row.quantity_used) > 0) saved.add(`${row.jobber_visit_id}:${row.material_id}`);
  }
  const hasAny = (visitId: string, ids: Set<string> | undefined) =>
    Boolean(ids) && [...(ids as Set<string>)].some((id) => saved.has(`${visitId}:${id}`));

  const inserts: { jobber_visit_id: string; material_id: string; quantity_used: number; unit_cost_at_time: number }[] = [];

  // Fuel from the mileage log.
  const fuel = fuelRateOn(rates, date);
  const miles = Number(mileageRow?.miles ?? 0);
  if (fuel && miles > 0) {
    for (const [visitId, share] of splitMiles(miles, visitIds)) {
      if (share <= 0 || hasAny(visitId, fuelIds)) continue;
      inserts.push({
        jobber_visit_id: visitId,
        material_id: fuel.id,
        quantity_used: share,
        unit_cost_at_time: Number(fuel.unit_cost ?? 0),
      });
      result.fuelFilled += 1;
    }
  }

  // Labor from job timers.
  const nameByUserId = new Map(
    ((users ?? []) as { id: string; name: string | null }[])
      .filter((u) => u.name)
      .map((u) => [u.id, u.name as string])
  );
  const laborRates = laborRatesOn(rates, date);
  for (const [visitId, perName] of timerHours(timers.rows, nameByUserId)) {
    for (const [name, hours] of perName) {
      const rate = laborRates.get(name);
      if (!rate || hasAny(visitId, laborIdsByName.get(name))) continue;
      inserts.push({
        jobber_visit_id: visitId,
        material_id: rate.id,
        quantity_used: hours,
        unit_cost_at_time: Number(rate.unit_cost ?? 0),
      });
      result.laborFilled += 1;
    }
  }

  if (inserts.length > 0) {
    const { error } = await supabaseServer
      .from("visit_material_usage")
      .upsert(inserts, { onConflict: "jobber_visit_id,material_id", ignoreDuplicates: true });
    if (error) throw new Error(`Couldn't save costs: ${error.message}`);
  }

  return result;
}

// Runs fillVisitCostsForDate for every day in [from, to].
export async function fillVisitCostsForRange(from: string, to: string): Promise<FillResult & { days: number }> {
  const total = { visits: 0, fuelFilled: 0, laborFilled: 0, days: 0 };
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86400000)) {
    const r = await fillVisitCostsForDate(d.toISOString().slice(0, 10));
    total.visits += r.visits;
    total.fuelFilled += r.fuelFilled;
    total.laborFilled += r.laborFilled;
    total.days += 1;
  }
  return total;
}
