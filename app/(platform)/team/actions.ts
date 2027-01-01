"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { hashPassword } from "@/lib/passwords";
import { requireAdmin } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { openLaborRate, syncLaborRateForUser } from "@/lib/laborRates";
import { startDayProblem } from "@/lib/laborRateHistory";
import { phoenixToday } from "@/lib/phoenixDate";
import type { ActionState } from "./actionState";

function cleanText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed ? trimmed : null;
}

function cleanRole(value: FormDataEntryValue | null): "admin" | "manager" | "staff" {
  if (value === "admin" || value === "manager") {
    return value;
  }

  return "staff";
}

function cleanHourlyRate(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

// Active admins other than `excludingId` — used to make sure an edit or
// delete never leaves the account with zero people who can log into
// Team/Settings.
async function countOtherActiveAdmins(excludingId: string): Promise<number> {
  const { count, error } = await supabaseServer
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("active", true)
    .neq("id", excludingId);

  if (error) {
    throw new Error(`Failed to check admin count: ${error.message}`);
  }

  return count ?? 0;
}

export async function addUser(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdmin();

  const name = cleanText(formData.get("name"));
  const email = cleanText(formData.get("email"));
  const password = cleanText(formData.get("password"));
  const role = cleanRole(formData.get("role"));
  const hourlyRate = cleanHourlyRate(formData.get("hourly_rate"));

  if (!name || !email || !password) {
    return { error: "Name, email, and a starting password are required." };
  }

  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  const { data, error } = await supabaseServer
    .from("users")
    .insert({
      name,
      email: email.toLowerCase(),
      password_hash: hashPassword(password),
      role,
      hourly_rate: hourlyRate,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: `A user with the email ${email} already exists.` };
    }

    return { error: `Failed to add user: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "user",
    entityId: data?.id ?? null,
    entityLabel: name,
    after: { name, email: email.toLowerCase(), role, hourly_rate: hourlyRate },
  });

  // Mirrors this rate into the point-in-time Labor Rate history that job
  // costing reads from (see lib/laborRates.ts) -- Team is the one place
  // staff enter a pay rate now, instead of also having to add it on
  // Materials & Costs.
  if (data?.id) {
    const syncError = await syncLaborRateForUser(data.id, name, hourlyRate);
    if (syncError) console.error(`Labor rate for new user ${data.id} failed:`, syncError);
  }

  revalidatePath("/team");
  revalidatePath("/materials");

  return { error: null };
}

export async function updateUser(
  id: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const currentUser = await requireAdmin();

  const name = cleanText(formData.get("name"));
  const role = cleanRole(formData.get("role"));
  const active = formData.get("active") === "on";
  const hourlyRate = cleanHourlyRate(formData.get("hourly_rate"));

  if (!name) {
    return { error: "Name is required." };
  }

  if (currentUser.id === id && (role !== "admin" || !active)) {
    return {
      error:
        "You can't remove your own admin access or deactivate your own account.",
    };
  }

  const willRemainActiveAdmin = role === "admin" && active;

  if (!willRemainActiveAdmin) {
    const otherAdmins = await countOtherActiveAdmins(id);

    if (otherAdmins === 0) {
      return {
        error:
          "This is the last active admin — promote someone else to admin first.",
      };
    }
  }

  const { data: before } = await supabaseServer
    .from("users")
    .select("name, role, active, hourly_rate")
    .eq("id", id)
    .maybeSingle();

  // A raise can start earlier than today: pay and job costs from that day
  // on use the new rate, and everything before keeps the old one.
  const today = phoenixToday();
  const startsOn = cleanText(formData.get("rate_starts")) ?? today;
  const rateChanged = hourlyRate !== null && before?.hourly_rate != null && Number(before.hourly_rate) !== hourlyRate;
  if (rateChanged) {
    const { open, error: rateError } = await openLaborRate(id, before.name);
    const problem = rateError ?? startDayProblem(startsOn, today, open?.start_date ?? null);
    if (problem) return { error: problem };
  }

  const { error } = await supabaseServer
    .from("users")
    .update({
      name,
      role,
      active,
      hourly_rate: hourlyRate,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return { error: `Failed to update user: ${error.message}` };
  }

  await recordAuditLog({
    actor: currentUser,
    action: "update",
    entityType: "user",
    entityId: id,
    entityLabel: name,
    before,
    after: { name, role, active, hourly_rate: hourlyRate, ...(rateChanged ? { rate_starts: startsOn } : {}) },
  });

  // Mirrors this rate into the point-in-time Labor Rate history that job
  // costing reads from (see lib/laborRates.ts) -- Team is the one place
  // staff edit a pay rate now, instead of also having to update it on
  // Materials & Costs.
  const syncError = await syncLaborRateForUser(id, name, hourlyRate, rateChanged ? startsOn : today);

  revalidatePath("/team");
  revalidatePath("/materials");

  return { error: syncError ? `The rate was saved, but its start day wasn't: ${syncError}` : null };
}

export async function resetUserPassword(
  id: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdmin();

  const password = cleanText(formData.get("password"));

  if (!password || password.length < 8) {
    return { error: "New password must be at least 8 characters." };
  }

  const { data: target } = await supabaseServer
    .from("users")
    .select("name")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabaseServer
    .from("users")
    .update({
      password_hash: hashPassword(password),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return { error: `Failed to reset password: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "user",
    entityId: id,
    entityLabel: target?.name ?? null,
    note:
      actor.id === id
        ? "Changed own password"
        : "Password reset by another admin",
  });

  revalidatePath("/team");

  return { error: null };
}

// Lost phone: an admin clears someone's two-step sign-in so they can log
// in with their password and set it up again. Needs a confirming click in
// the UI; recorded in the audit log.
export async function resetUserTwoFactor(
  id: string,
  _prevState: ActionState
): Promise<ActionState> {
  const actor = await requireAdmin();

  const { data: target } = await supabaseServer
    .from("users")
    .select("name")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabaseServer
    .from("users")
    .update({
      two_factor_enabled: false,
      two_factor_method: null,
      two_factor_phone: null,
      sms_code_hash: null,
      sms_code_expires_at: null,
      totp_secret_enc: null,
      two_factor_enrolled_at: null,
      totp_last_step: null,
      two_factor_recovery_hashes: [],
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return { error: `Failed to reset two-step sign-in: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "user",
    entityId: id,
    entityLabel: target?.name ?? null,
    note: "Two-step sign-in reset by an admin",
  });

  revalidatePath("/team");

  return { error: null };
}

export async function deleteUser(
  id: string,
  _prevState: ActionState
): Promise<ActionState> {
  const currentUser = await requireAdmin();

  if (currentUser.id === id) {
    return { error: "You can't delete your own account." };
  }

  const { data: target, error: lookupError } = await supabaseServer
    .from("users")
    .select("name, email, role, active, hourly_rate")
    .eq("id", id)
    .maybeSingle();

  if (lookupError) {
    return { error: `Failed to look up user: ${lookupError.message}` };
  }

  if (target?.role === "admin" && target?.active) {
    const otherAdmins = await countOtherActiveAdmins(id);

    if (otherAdmins === 0) {
      return {
        error:
          "This is the last active admin — promote someone else before removing this account.",
      };
    }
  }

  const { error } = await supabaseServer.from("users").delete().eq("id", id);

  if (error) {
    return { error: `Failed to delete user: ${error.message}` };
  }

  await recordAuditLog({
    actor: currentUser,
    action: "delete",
    entityType: "user",
    entityId: id,
    entityLabel: target?.name ?? null,
    before: target,
  });

  revalidatePath("/team");

  return { error: null };
}
