"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/currentUser";
import { generateMileageForDate } from "@/lib/mileageLog";
import { fillVisitCostsForDate } from "@/lib/autoVisitCosts";
import { toPhoenixDateString } from "@/lib/phoenixDate";

export type MileageActionResult = { error: string | null; message?: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BACKFILL_DAYS = 45;

function todayPhoenix(): string {
  return toPhoenixDateString(new Date().toISOString()) ?? "";
}

export async function addExtraTrip(
  _previous: MileageActionResult,
  formData: FormData
): Promise<MileageActionResult> {
  const user = await requireAdmin();

  const date = String(formData.get("trip_date") ?? "");
  const miles = Number(formData.get("miles"));
  const purpose = String(formData.get("purpose") ?? "").trim() || "Business errand";
  const description = String(formData.get("description") ?? "").trim() || null;

  if (!DATE_PATTERN.test(date)) return { error: "Pick the date of the trip." };
  if (date > todayPhoenix()) return { error: "That date is in the future." };
  if (!Number.isFinite(miles) || miles <= 0 || miles > 2000) return { error: "Enter the miles driven." };

  const { error } = await supabaseServer.from("mileage_entries").insert({
    trip_date: date,
    kind: "extra",
    miles: Math.round(miles * 10) / 10,
    purpose,
    description,
    created_by_name: user.name,
  });

  if (error) return { error: error.message };

  revalidatePath("/equipment/truck");
  return { error: null, message: "Trip added." };
}

export async function deleteMileageEntry(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabaseServer.from("mileage_entries").delete().eq("id", id);
  revalidatePath("/equipment/truck");
}

// Works out one day, or a range of days, from the visits finished then.
// Used for days before the nightly job existed and to re-run a day after a
// visit time or customer address was fixed.
export async function recalculateMileage(
  _previous: MileageActionResult,
  formData: FormData
): Promise<MileageActionResult> {
  await requireAdmin();

  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "") || from;

  if (!DATE_PATTERN.test(from) || !DATE_PATTERN.test(to)) return { error: "Pick the dates." };
  if (to < from) return { error: "The end date is before the start date." };
  if (to > todayPhoenix()) return { error: "Dates in the future cannot be calculated." };

  const days: string[] = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86400000)) {
    days.push(d.toISOString().slice(0, 10));
  }

  if (days.length > MAX_BACKFILL_DAYS) {
    return { error: `Pick at most ${MAX_BACKFILL_DAYS} days at a time.` };
  }

  let saved = 0;
  let totalMiles = 0;
  let unmeasured = 0;

  for (const day of days) {
    try {
      const result = await generateMileageForDate(day);
      // Fill any still-empty Fuel/Labor for that day's visits too.
      await fillVisitCostsForDate(day).catch((fillError) =>
        console.error(`Auto job costs failed for ${day}:`, fillError)
      );
      if (result.status === "saved") {
        if (result.miles === 0 && result.incomplete) unmeasured++;
        else {
          saved++;
          totalMiles += result.miles;
          if (result.incomplete) unmeasured++;
        }
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not calculate mileage." };
    }
  }

  revalidatePath("/equipment/truck");

  const parts = [`${saved} day${saved === 1 ? "" : "s"} saved (${totalMiles.toFixed(1)} miles).`];
  if (unmeasured > 0) {
    parts.push(`${unmeasured} day${unmeasured === 1 ? "" : "s"} had a drive that could not be measured (missing address or Google did not answer).`);
  }

  return { error: null, message: parts.join(" ") };
}
