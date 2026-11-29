"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { requireManager } from "@/lib/currentUser";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { addMonths } from "@/lib/truckMaintenanceLogic";

export type TruckActionResult = { error: string | null; message?: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function optionalNumber(value: FormDataEntryValue | null): number | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  const n = Number(text.replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

export async function addTruckEntry(
  _previous: TruckActionResult,
  formData: FormData
): Promise<TruckActionResult> {
  const user = await requireManager();

  const date = String(formData.get("service_date") ?? "");
  const serviceType = String(formData.get("service_type") ?? "").trim();
  const odometer = optionalNumber(formData.get("odometer_miles"));
  const cost = optionalNumber(formData.get("cost"));
  const repeatMiles = optionalNumber(formData.get("repeat_miles"));
  const repeatMonths = optionalNumber(formData.get("repeat_months"));
  const vendor = String(formData.get("vendor") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const today = toPhoenixDateString(new Date().toISOString()) ?? "";

  if (!DATE_PATTERN.test(date)) return { error: "Pick the date." };
  if (date > today) return { error: "That date is in the future." };
  if (!serviceType) return { error: "Say what was done (for example Oil change)." };
  for (const n of [odometer, cost, repeatMiles, repeatMonths]) {
    if (n !== null && (Number.isNaN(n) || n < 0)) return { error: "Miles, cost and repeat values must be positive numbers." };
  }
  if (repeatMiles !== null && repeatMiles > 0 && odometer === null) {
    return { error: "Enter the odometer reading so the next due mileage can be worked out." };
  }

  const nextDueMiles =
    repeatMiles !== null && repeatMiles > 0 && odometer !== null ? Math.round(odometer + repeatMiles) : null;
  const nextDueDate =
    repeatMonths !== null && repeatMonths > 0 ? addMonths(date, Math.round(repeatMonths)) : null;

  const { error } = await supabaseServer.from("truck_service_log").insert({
    service_date: date,
    odometer_miles: odometer !== null ? Math.round(odometer) : null,
    service_type: serviceType,
    vendor,
    cost: cost !== null ? Math.round(cost * 100) / 100 : null,
    notes,
    next_due_miles: nextDueMiles,
    next_due_date: nextDueDate,
    created_by_name: user.name,
  });

  if (error) return { error: error.message };

  revalidatePath("/equipment/truck");
  return { error: null, message: "Saved." };
}

export async function deleteTruckEntry(formData: FormData): Promise<void> {
  await requireManager();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabaseServer.from("truck_service_log").delete().eq("id", id);
  revalidatePath("/equipment/truck");
}

// Edits an existing entry. The "next due" miles and date are entered
// directly here (the add form works them out from "every N miles/months").
export async function updateTruckEntry(
  _previous: TruckActionResult,
  formData: FormData
): Promise<TruckActionResult> {
  await requireManager();

  const id = String(formData.get("id") ?? "");
  const date = String(formData.get("service_date") ?? "");
  const serviceType = String(formData.get("service_type") ?? "").trim();
  const odometer = optionalNumber(formData.get("odometer_miles"));
  const cost = optionalNumber(formData.get("cost"));
  const nextMiles = optionalNumber(formData.get("next_due_miles"));
  const nextDateRaw = String(formData.get("next_due_date") ?? "").trim();
  const vendor = String(formData.get("vendor") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const today = toPhoenixDateString(new Date().toISOString()) ?? "";

  if (!id) return { error: "Missing entry." };
  if (!DATE_PATTERN.test(date)) return { error: "Pick the date." };
  if (date > today) return { error: "That date is in the future." };
  if (!serviceType) return { error: "Say what was done." };
  if (nextDateRaw && !DATE_PATTERN.test(nextDateRaw)) return { error: "The next due date is not valid." };
  for (const n of [odometer, cost, nextMiles]) {
    if (n !== null && (Number.isNaN(n) || n < 0)) return { error: "Miles and cost must be positive numbers." };
  }

  const { error } = await supabaseServer
    .from("truck_service_log")
    .update({
      service_date: date,
      odometer_miles: odometer !== null ? Math.round(odometer) : null,
      service_type: serviceType,
      vendor,
      cost: cost !== null ? Math.round(cost * 100) / 100 : null,
      notes,
      next_due_miles: nextMiles !== null ? Math.round(nextMiles) : null,
      next_due_date: nextDateRaw || null,
    })
    .eq("id", id);

  if (error) return { error: error.message };

  revalidatePath("/equipment/truck");
  return { error: null, message: "Saved." };
}
