"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { rescheduleJobberVisit, skipJobberVisit } from "@/lib/jobberVisit";
import { fetchScheduleVisits } from "@/lib/scheduleData";
import type { ScheduleVisit } from "./types";

// Arizona doesn't observe DST, so Phoenix local time is always UTC-7 —
// same fixed-offset assumption schedule/page.tsx already makes. Used to
// translate the Phoenix-local date/time this app collects back into the
// UTC timestamp jobber_visits (the local mirror the schedule/my-day/
// job-costs pages actually read) stores everything in.
const BUSINESS_UTC_OFFSET = "-07:00";

function toUtcIso(date: string, time: string): string | null {
  const parsed = new Date(`${date}T${time}:00${BUSINESS_UTC_OFFSET}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function revalidateVisitPaths(): void {
  revalidatePath("/schedule");
  revalidatePath("/my-day");
  revalidatePath("/job-costs");
  revalidatePath("/recurring-services");
}

// Moves a single visit's date/time in Jobber (see lib/jobberVisit.ts's
// rescheduleJobberVisit for the mutation itself), then mirrors the same
// change onto the local jobber_visits row directly — the schedule/my-day/
// job-costs pages all read that local table, not live Jobber, so without
// this the moved visit would still show at its old slot until the
// VISIT_UPDATE webhook round-trips back (usually fast, but no reason to
// make staff wait or refresh twice for something we already know
// succeeded).
//
// Called directly from client components (the schedule detail modal's
// reschedule form, and month-view drag-and-drop) via useTransition, not
// bound to a <form action>, so it returns an { error } result instead of
// redirecting — the caller stays on the same calendar view either way.
export async function rescheduleVisit(
  visitId: string,
  date: string,
  startTime: string | null,
  endTime: string | null
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in to reschedule a visit." };
  }

  if (!visitId || !date) {
    return { error: "Missing visit or date." };
  }

  // The visit's current date, so a move to a different day can reset its
  // reminders below.
  const { data: before } = await supabaseServer
    .from("jobber_visits")
    .select("start_at")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  const result = await rescheduleJobberVisit({
    visitId,
    date,
    startTime,
    endTime,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (startTime) {
    const iso = toUtcIso(date, startTime);
    if (iso) {
      updates.start_at = iso;
      // A confirmation (migration 061) was for the OLD date/time -- clear
      // it so a moved visit doesn't keep showing the checkmark on
      // Schedule/My Day for a slot the customer never actually confirmed.
      // The token itself stays put; the same confirm link keeps working,
      // it just needs clicking again.
      updates.confirmed_at = null;
    }
  }

  if (endTime) {
    const iso = toUtcIso(date, endTime);
    if (iso) updates.end_at = iso;
  }

  await supabaseServer
    .from("jobber_visits")
    .update(updates)
    .eq("jobber_visit_id", visitId);

  // Moved to a different day: the 4-day and 2-day reminders already sent
  // were for the old date, so forget them and the customer gets them
  // again for the new date (Ryan, 2026-12-07: Tina Aghassi, Miranda Rocha
  // and Amy Quinn stopped getting reminders after rescheduling). The
  // confirmation was cleared above, so confirming the new date's 4-day
  // reminder still skips the 2-day one, same as always.
  const oldDate = before?.start_at ? toPhoenixDateString(before.start_at as string) : null;

  if (updates.start_at && oldDate !== date) {
    const { error: resetError } = await supabaseServer
      .from("visit_reminders_sent")
      .delete()
      .eq("jobber_visit_id", visitId);

    if (resetError) {
      console.error(`Couldn't reset reminders for rescheduled visit ${visitId}:`, resetError.message);
    }
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit",
    entityId: visitId,
    entityLabel: "Reschedule visit",
    after: { date, start_time: startTime, end_time: endTime },
  });

  revalidateVisitPaths();

  return { error: null };
}

// Sets the full list of crew members assigned to a single visit —
// replaces whatever was there before with exactly `userIds` (so a big
// job can have 2+ people, see 018_visit_assignments_multi.sql). Local
// table, not synced to/from Jobber's own assignedUsers concept — see
// 017_add_visit_assignments.sql's header comment for why. Managers/admins
// only, enforced here (not just in the UI) since this is a Server Action
// any signed-in session could in principle call directly.
export async function setVisitAssignees(
  visitId: string,
  userIds: string[]
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in to assign a visit." };
  }

  if (actor.role !== "admin" && actor.role !== "manager") {
    return { error: "Only managers and admins can assign visits." };
  }

  if (!visitId) {
    return { error: "Missing visit." };
  }

  const { error: deleteError } = await supabaseServer
    .from("visit_assignments")
    .delete()
    .eq("jobber_visit_id", visitId);

  if (deleteError) {
    return { error: deleteError.message };
  }

  const uniqueUserIds = Array.from(new Set(userIds));

  if (uniqueUserIds.length > 0) {
    const { error: insertError } = await supabaseServer
      .from("visit_assignments")
      .insert(
        uniqueUserIds.map((userId) => ({
          jobber_visit_id: visitId,
          assigned_user_id: userId,
          assigned_by: actor.id,
          assigned_at: new Date().toISOString(),
        }))
      );

    if (insertError) {
      return { error: insertError.message };
    }
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit_assignment",
    entityId: visitId,
    entityLabel:
      uniqueUserIds.length > 0 ? "Assign visit" : "Unassign visit",
    after: { assigned_user_ids: uniqueUserIds },
  });

  revalidateVisitPaths();

  return { error: null };
}

// "Skip" this one occurrence — see lib/jobberVisit.ts's skipJobberVisit
// header comment: Jobber has no dedicated "skip" primitive, deleting the
// single visit IS the mechanism, and it doesn't touch the job or any
// other visit. Same local cleanup as handleDestroyedVisit in
// lib/jobberWebhookProcessor.ts (that VISIT_DESTROY webhook will also
// fire for this and re-run the same cleanup — harmless, deleting an
// already-deleted row is a no-op).
export async function skipVisit(
  visitId: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in to skip a visit." };
  }

  if (!visitId) {
    return { error: "Missing visit." };
  }

  // Captured before the row is deleted below, purely so the audit entry
  // can say WHICH job and date was skipped -- lib/recurringGaps.ts reads
  // that back to tell a deliberate skip from a schedule that silently
  // lost a visit. Best-effort: a failed lookup never blocks the skip.
  const { data: skippedVisit } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_job_id, start_at, title, customer_name, jobber_invoice_id")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  const result = await skipJobberVisit(visitId);

  if (!result.ok) {
    return { error: result.error };
  }

  await supabaseServer
    .from("visit_material_usage")
    .delete()
    .eq("jobber_visit_id", visitId);

  await supabaseServer
    .from("visit_equipment_usage")
    .delete()
    .eq("jobber_visit_id", visitId);

  await supabaseServer.from("jobber_visits").delete().eq("jobber_visit_id", visitId);

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "visit",
    entityId: visitId,
    entityLabel: "Skip visit",
    before: skippedVisit
      ? {
          jobber_job_id: skippedVisit.jobber_job_id,
          start_at: skippedVisit.start_at,
          title: skippedVisit.title,
          customer_name: skippedVisit.customer_name,
          // Set when the visit was already invoiced -- for a pay-ahead
          // customer, already paid for. lib/autopayPrepay.ts lists
          // those in the daily digest so the money gets dealt with.
          jobber_invoice_id: skippedVisit.jobber_invoice_id,
        }
      : null,
  });

  revalidateVisitPaths();

  return { error: null };
}

// One whole calendar month of visits, for the phone Schedule list that
// loads the next (or previous) month as you scroll. monthKey is "YYYY-MM".
export async function loadScheduleMonth(
  monthKey: string
): Promise<{ visits: ScheduleVisit[]; error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) return { visits: [], error: "You must be signed in." };

  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);

  if (!match) return { visits: [], error: "Bad month." };

  const year = Number(match[1]);
  const month = Number(match[2]);

  if (month < 1 || month > 12) return { visits: [], error: "Bad month." };

  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  const result = await fetchScheduleVisits(start, end);

  return { visits: result.enrichedVisits, error: result.errorMessage };
}
