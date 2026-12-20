"use server";

// "Fill from mileage & timers" on Log Job Costs: fills any still-empty
// Fuel (from the Truck mileage log) and Labor (from job timers) for the
// last 31 days. Never changes anything entered by hand. See
// lib/autoVisitCosts.ts.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/currentUser";
import { fillVisitCostsForRange } from "@/lib/autoVisitCosts";
import { toPhoenixDateString } from "@/lib/phoenixDate";

export async function fillCostsFromMileageAndTimers(): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) throw new Error("You must be signed in.");

  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const from = toPhoenixDateString(new Date(Date.now() - 30 * 86400000).toISOString()) ?? today;

  const result = await fillVisitCostsForRange(from, today);

  revalidatePath("/job-costs");
  revalidatePath("/job-costing-analytics");
  redirect(`/job-costs?filled=${result.fuelFilled}-${result.laborFilled}`);
}
