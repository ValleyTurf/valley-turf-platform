// Keeps the point-in-time "Labor - <name>" rows in the materials table
// (Materials & Costs' "Current Labor Rates" box, matched by job costing
// via lib/laborMaterialName.ts) in sync with a single edit on Team's
// Hourly Rate field.
//
// Before this, Team's Hourly Rate (users.hourly_rate, used only by
// /timecards and /timeclock for payroll) and Materials & Costs' Labor
// Rates (date-ranged rows in materials, used only by job costing) were
// two disconnected numbers for the same thing -- staff had to enter a
// rate change in both places, and forgetting the second one (as
// happened: Finnley and Ryan had a Labor Rate entry but no Team hourly
// rate, so Timecards' Pay column showed blank) silently broke payroll
// while job costing kept working, or vice versa.
//
// Team is now the one place staff edit pay rate. Call
// syncLaborRateForUser after every users insert/update that touches
// hourly_rate, and it does exactly what a manual Materials & Costs edit
// used to require by hand: close out the old open-ended labor-rate row
// and open a new one dated the day the rate starts, so job costing on past
// jobs keeps using whatever rate was actually in effect then. A raise
// entered late (Ryan, 2027-01-01: Finnley's from Dec 20) also re-prices the
// time already saved on visits from that day on.
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { formatLaborMaterialName, parseLaborEmployeeName } from "@/lib/laborMaterialName";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { selectByIds } from "@/lib/selectByIds";
import { getPhoenixTodayKey } from "@/lib/payPeriods";

// Calendar-day math on a YYYY-MM-DD key, not a real timestamp -- same
// Date.UTC approach lib/payPeriods.ts uses for daysInMonth(), to avoid
// any DST/timezone drift from treating this as a moment instead of a
// plain date.
function dayBefore(dateKeyStr: string): string {
  const [year, month, day] = dateKeyStr.split("-").map(Number);
  const prev = new Date(Date.UTC(year, month - 1, day - 1));

  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}-${String(
    prev.getUTCDate()
  ).padStart(2, "0")}`;
}

type OpenLaborRow = {
  id: string;
  name: string;
  unit_cost: number | string;
  start_date: string | null;
};

// This person's open-ended row, if any: "in effect until further notice".
// The most recent one if there are several. A row with no user on it (typed
// on Materials & Costs) counts when the name matches.
export async function openLaborRate(userId: string, name: string): Promise<{ open: OpenLaborRow | null; error: string | null }> {
  const { data, error } = await supabaseServer
    .from("materials")
    .select("id, name, unit_cost, start_date, user_id")
    .eq("unit_label", "hour")
    .is("end_date", null)
    .order("start_date", { ascending: false });
  if (error) return { open: null, error: error.message };

  const rows = (data ?? []) as (OpenLaborRow & { user_id: string | null })[];
  return {
    open:
      rows.find((row) => row.user_id === userId) ??
      rows.find((row) => !row.user_id && parseLaborEmployeeName(row.name) === name) ??
      null,
    error: null,
  };
}

// Moves time saved on visits from `startsOn` on to the new rate.
async function repriceVisits(fromId: string, toId: string, rate: number, startsOn: string): Promise<string | null> {
  const { data: usage, error } = await fetchAllRows<{ jobber_visit_id: string }>((from, to) =>
    supabaseServer.from("visit_material_usage").select("jobber_visit_id").eq("material_id", fromId).order("jobber_visit_id").range(from, to)
  );
  if (error) return error.message;

  const { rows: visits, error: visitError } = await selectByIds<{
    jobber_visit_id: string;
    start_at: string | null;
    completed_at: string | null;
  }>(
    "jobber_visits",
    "jobber_visit_id, start_at, completed_at",
    "jobber_visit_id",
    usage.map((row) => row.jobber_visit_id)
  );
  if (visitError) return String(visitError);

  const ids = visits
    .filter((visit) => (toPhoenixDateString(visit.completed_at ?? visit.start_at) ?? "") >= startsOn)
    .map((visit) => visit.jobber_visit_id);
  for (let i = 0; i < ids.length; i += 100) {
    const { error: updateError } = await supabaseServer
      .from("visit_material_usage")
      .update({ material_id: toId, unit_cost_at_time: rate })
      .eq("material_id", fromId)
      .in("jobber_visit_id", ids.slice(i, i + 100));
    if (updateError) return updateError.message;
  }
  return null;
}

// Returns what went wrong, or null. The caller has already checked
// `startsOn` with startDayProblem.
export async function syncLaborRateForUser(
  userId: string,
  name: string,
  hourlyRate: number | null,
  startsOn: string = getPhoenixTodayKey()
): Promise<string | null> {
  const { open, error: lookupError } = await openLaborRate(userId, name);
  if (lookupError) return lookupError;

  const canonicalName = formatLaborMaterialName(name);
  const update = async (id: string, values: Record<string, unknown>) =>
    (await supabaseServer.from("materials").update(values).eq("id", id)).error?.message ?? null;

  if (hourlyRate === null) {
    // Rate cleared: past jobs keep whatever rate was in effect.
    return open ? update(open.id, { end_date: dayBefore(getPhoenixTodayKey()), user_id: userId }) : null;
  }

  if (open && Number(open.unit_cost) === hourlyRate) {
    return open.name === canonicalName ? null : update(open.id, { name: canonicalName });
  }

  // Changed twice for the same day: fix that row instead of ending it the
  // day before it started.
  if (open && open.start_date === startsOn) {
    return (
      (await update(open.id, { name: canonicalName, unit_cost: hourlyRate, user_id: userId })) ??
      (await repriceVisits(open.id, open.id, hourlyRate, startsOn))
    );
  }

  const { data: added, error: insertError } = await supabaseServer
    .from("materials")
    .insert({
      name: canonicalName,
      unit_label: "hour",
      unit_cost: hourlyRate,
      start_date: startsOn,
      end_date: null,
      user_id: userId,
    })
    .select("id")
    .single();
  if (insertError) return insertError.message;
  if (!open) return null;

  return (
    (await update(open.id, { end_date: dayBefore(startsOn), user_id: userId })) ??
    (await repriceVisits(open.id, added.id as string, hourlyRate, startsOn))
  );
}
