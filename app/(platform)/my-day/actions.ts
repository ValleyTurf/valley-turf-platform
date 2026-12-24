"use server";

import { matchQuickEntryEquipment, quickEquipmentFieldName } from "@/lib/quickEntryEquipment";
import { phoenixToday } from "@/lib/phoenixDate";
import { revalidatePath } from "next/cache";
import { resolveQueuedTime, stopTimeAfterStart } from "@/lib/offlineTime";
import { autoInvoiceVisit } from "@/lib/autoInvoice";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { completeJobberVisit } from "@/lib/jobberVisit";
import { closeOneOffJobIfComplete } from "@/lib/nativeJobs";
import { insertVisitNote, parsePhotoPathsField } from "@/lib/visitNotes";
import { sendOnMyWaySms } from "@/lib/notifications";
import { getNotificationRecipients } from "@/lib/customerContacts";

// Kept as a private, file-local copy of the same list rendered on the My
// Day page (QUICK_ENTRY_MATERIALS/QUICK_ENTRY_EQUIPMENT in page.tsx) —
// this file is "use server" and can only export async functions, so
// there's no way to share one constant between the two without a third
// file just for this. If the curated list ever changes, update both.
const QUICK_ENTRY_MATERIALS = ["Infill", "OxyTurf"];

// Marks a stop done from the field — see lib/jobberVisit.ts's
// completeJobberVisit for the mutation itself. A plain <form action>
// rather than useTransition/client state (unlike the schedule page's
// reschedule/skip/assign, which all need instant local feedback in a
// modal that stays open) — My Day is otherwise a fully server-rendered
// page, and revalidatePath here is enough to make the completed stop's
// badge flip to "Done" on the next render.
async function completeVisitCore(
  actor: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>,
  visitId: string,
  completedAtOverride: string | null
): Promise<{ error: string | null }> {
  const result = await completeJobberVisit(visitId);

  if (!result.ok) {
    // My Day has no error-banner slot today (this is a plain form, not a
    // client component with local state) — logged server-side so a
    // failure is at least visible in Vercel's logs rather than silently
    // swallowed. Worth adding an inline error surface if this turns out
    // to fail often in practice.
    console.error(`completeVisit failed for ${visitId}:`, result.error);
    return { error: result.error };
  }

  const { data: visitRow } = await supabaseServer
    .from("jobber_visits")
    .update({
      visit_status: "COMPLETED",
      completed_at:
        completedAtOverride ?? result.value.completedAt ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("jobber_visit_id", visitId)
    .select("jobber_job_id, source")
    .maybeSingle();

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit",
    entityId: visitId,
    entityLabel: "Mark visit complete",
  });

  // Ryan (2026-10-08): "if it is a one time job, can the job close out
  // rather than staying as an open job?" -- see
  // closeOneOffJobIfComplete's own header comment (lib/nativeJobs.ts)
  // for the full reasoning. Scoped to native visits only; a
  // Jobber-sourced visit's job (source !== "native") is left alone.
  // Best-effort: a failure here shouldn't block the visit itself from
  // being marked complete, which already succeeded above.
  if (visitRow?.source === "native" && visitRow.jobber_job_id) {
    const closeResult = await closeOneOffJobIfComplete(visitRow.jobber_job_id);

    if (!closeResult.ok) {
      console.error(
        `completeVisit: closeOneOffJobIfComplete failed for job ${visitRow.jobber_job_id}:`,
        closeResult.error
      );
    }
  }

  // Invoice automatically when that's turned on (lib/autoInvoice.ts).
  // Best-effort: the visit is already complete, and anything that can't be
  // invoiced automatically stays on Ready to Invoice as before.
  try {
    await autoInvoiceVisit(visitId, actor);
  } catch (error) {
    console.error(`Automatic invoicing failed for visit ${visitId}:`, error);
  }

  revalidatePath("/my-day");
  revalidatePath("/schedule");
  revalidatePath("/job-costs");
  revalidatePath("/recurring-services");
  revalidatePath("/jobs");
  revalidatePath("/invoices");

  return { error: null };
}

export async function completeVisit(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  const visitId = formData.get("visit_id");

  if (!actor || typeof visitId !== "string" || !visitId) {
    return;
  }

  await completeVisitCore(actor, visitId, null);
}

// Mark Complete from My Day, used both right away and when the phone sends
// a completion it saved while it had no signal (atIso = when it was
// tapped). Safe to send twice: an already-completed visit is left alone.
export async function completeVisitFromPhone(
  visitId: string,
  atIso: string | null
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) return { error: "You must be signed in." };
  if (!visitId) return { error: "Missing visit." };

  const { data: visit } = await supabaseServer
    .from("jobber_visits")
    .select("visit_status")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (!visit) return { error: "That visit no longer exists." };
  if (((visit.visit_status as string | null) ?? "").toUpperCase() === "COMPLETED") {
    return { error: null };
  }

  return completeVisitCore(actor, visitId, resolveQueuedTime(atIso));
}

// Job timer — entirely local (see 019_add_visit_time_logs.sql's header
// comment for why), kept as its own Start/Stop pair rather than folded
// into completeVisit above: a tech might need to stop the clock for a
// break or because they're coming back later without the visit actually
// being finished, so tying "stop" to "complete" would be wrong more
// often than it'd save a tap. These take typed args and return
// {error, ...} rather than FormData/void — called from VisitTimer.tsx
// (a client component, since the live-ticking elapsed display needs
// real client state) via useTransition, not a plain form.
export async function startVisitTimer(
  visitId: string
): Promise<{ error: string | null; timeLogId: string | null; startedAt: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in.", timeLogId: null, startedAt: null };
  }

  if (!visitId) {
    return { error: "Missing visit.", timeLogId: null, startedAt: null };
  }

  // One active timer per person, globally — a tech can't physically be
  // clocked into two jobs at once. Checked here (not just relied on as
  // a UI affordance) since this is a Server Action any signed-in session
  // could call directly.
  const { data: existing } = await supabaseServer
    .from("visit_time_logs")
    .select("id, jobber_visit_id")
    .eq("user_id", actor.id)
    .is("stopped_at", null)
    .maybeSingle();

  if (existing) {
    if (existing.jobber_visit_id === visitId) {
      return {
        error: "Timer's already running for this visit.",
        timeLogId: null,
        startedAt: null,
      };
    }

    const { data: otherVisit } = await supabaseServer
      .from("jobber_visits")
      .select("customer_name")
      .eq("jobber_visit_id", existing.jobber_visit_id)
      .maybeSingle();

    return {
      error: `You already have a timer running for ${otherVisit?.customer_name ?? "another visit"} — stop that one first.`,
      timeLogId: null,
      startedAt: null,
    };
  }

  const startedAt = new Date().toISOString();

  const { data, error } = await supabaseServer
    .from("visit_time_logs")
    .insert({ jobber_visit_id: visitId, user_id: actor.id, started_at: startedAt })
    .select("id")
    .single();

  if (error) {
    return { error: error.message, timeLogId: null, startedAt: null };
  }

  revalidatePath("/my-day");

  return { error: null, timeLogId: data.id as string, startedAt };
}

export async function stopVisitTimer(
  timeLogId: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (!timeLogId) {
    return { error: "Missing timer." };
  }

  const { error } = await supabaseServer
    .from("visit_time_logs")
    .update({ stopped_at: new Date().toISOString() })
    .eq("id", timeLogId)
    .eq("user_id", actor.id)
    .is("stopped_at", null);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/my-day");

  return { error: null };
}

// Start a visit timer that was tapped on a phone with no signal, at the
// time it was tapped. Safe to send twice. If the person still had another
// visit's timer running, that one is stopped at the moment this one
// started, so the time is not lost or double counted.
export async function startVisitTimerFromPhone(
  visitId: string,
  atIso: string | null
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) return { error: "You must be signed in." };
  if (!visitId) return { error: "Missing visit." };

  const startedAt = resolveQueuedTime(atIso);

  const { data: open } = await supabaseServer
    .from("visit_time_logs")
    .select("id, jobber_visit_id, started_at")
    .eq("user_id", actor.id)
    .is("stopped_at", null);

  for (const row of open ?? []) {
    if (row.jobber_visit_id === visitId) return { error: null };

    await supabaseServer
      .from("visit_time_logs")
      .update({ stopped_at: stopTimeAfterStart(row.started_at as string, startedAt) })
      .eq("id", row.id);
  }

  const { error } = await supabaseServer
    .from("visit_time_logs")
    .insert({ jobber_visit_id: visitId, user_id: actor.id, started_at: startedAt });

  if (error) return { error: error.message };

  revalidatePath("/my-day");
  return { error: null };
}

// Stop this person's running timer on a visit, at the time it was tapped on
// the phone. Nothing running (already stopped) counts as done.
export async function stopVisitTimerFromPhone(
  visitId: string,
  atIso: string | null
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) return { error: "You must be signed in." };
  if (!visitId) return { error: "Missing visit." };

  const stoppedAt = resolveQueuedTime(atIso);

  const { data: open } = await supabaseServer
    .from("visit_time_logs")
    .select("id, started_at")
    .eq("user_id", actor.id)
    .eq("jobber_visit_id", visitId)
    .is("stopped_at", null);

  for (const row of open ?? []) {
    const { error } = await supabaseServer
      .from("visit_time_logs")
      .update({ stopped_at: stopTimeAfterStart(row.started_at as string, stoppedAt) })
      .eq("id", row.id)
      .is("stopped_at", null);

    if (error) return { error: error.message };
  }

  revalidatePath("/my-day");
  return { error: null };
}


// Quick job-cost entry for the crew: Infill/OxyTurf usage and
// Blower/Power Broom/Vacuum equipment, right on the My Day card, instead
// of making a tech wait for a manager to log it later on the full /job-costs
// page (which still exists for the fuller material list plus
// manager-only fields like mileage/fuel). Writes to the exact same
// visit_material_usage/visit_equipment_usage tables /job-costs reads
// from, so anything saved here shows up there immediately — same "value
// present = save, blank = leave untouched" behavior for materials as
// saveVisitCosts (app/(platform)/materials/actions.ts), and the same
// "delete then re-insert checked ones" pattern for equipment.
export async function saveVisitJobCostQuickEntry(
  visitId: string,
  formData: FormData
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (!visitId) {
    return { error: "Missing visit." };
  }

  // Same "lowercase, spaces -> underscores" transform the My Day page
  // uses to build each field's name= attribute — quickEntryFieldKey() in
  // my-day/page.tsx. Kept as an independent copy rather than a shared
  // import: this file is "use server" and can only export async
  // functions (see the commit that fixed the Vercel build for exporting
  // a plain constant from a 'use server' file), so a shared helper isn't
  // an option without a third file just for this.
  function fieldKey(name: string): string {
    return name.toLowerCase().replace(/\s+/g, "_");
  }

  const materialFields = QUICK_ENTRY_MATERIALS.map((materialName) => ({
    formKey: fieldKey(materialName),
    materialName,
  }));

  const [materialsResult, equipmentResult] = await Promise.all([
    supabaseServer
      .from("materials")
      .select("id, name, unit_cost, end_date")
      .in(
        "name",
        materialFields.map((field) => field.materialName)
      ),
    supabaseServer.from("equipment").select("id, name, retired_date"),
  ]);

  // Same loose name match the My Day page uses to decide which equipment
  // shows as a checkbox (lib/quickEntryEquipment.ts).
  // The checkboxes the card actually showed (JobCostQuickEntryForm sends
  // their ids), so the save always lines up with what the crew saw. Ryan,
  // 2026-12-08: Power Broom ticked on My Day never showed on Log Job
  // Costs -- this used to re-match equipment by name here WITHOUT the
  // page's "not retired" filter, so it could pick an old, retired Power
  // Broom row whose checkbox wasn't on the card, read it as unticked, and
  // save nothing. Falls back to that match (now limited to equipment that
  // isn't retired) for anything sent without the list.
  const allEquipment = (equipmentResult.data ?? []) as { id: string; name: string; retired_date: string | null }[];
  const shownIds = String(formData.get("quick_equipment_ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const today = phoenixToday();
  const quickEquipment =
    shownIds.length > 0
      ? allEquipment.filter((item) => shownIds.includes(item.id))
      : matchQuickEntryEquipment(
          allEquipment.filter((item) => !item.retired_date || item.retired_date > today)
        );

  const materialByName = new Map<
    string,
    { id: string; unit_cost: number }
  >();
  // Only the current row for each material (a price change starts a new
  // row and ends the old one) -- the same rows My Day and Log Job Costs
  // show. Taking whichever came back last could save the amount against an
  // old row those pages no longer list.
  const todayIso = phoenixToday();
  for (const row of materialsResult.data ?? []) {
    const endDate = row.end_date as string | null;
    if (endDate && endDate <= todayIso) continue;
    materialByName.set(row.name as string, {
      id: row.id as string,
      unit_cost: Number(row.unit_cost ?? 0),
    });
  }

  const usageRows: {
    jobber_visit_id: string;
    material_id: string;
    quantity_used: number;
    unit_cost_at_time: number;
  }[] = [];

  for (const field of materialFields) {
    const material = materialByName.get(field.materialName);
    if (!material) continue;

    const rawValue = formData.get(field.formKey);
    const quantity =
      typeof rawValue === "string" ? Number(rawValue.trim()) : NaN;

    if (!Number.isFinite(quantity) || quantity <= 0) continue;

    usageRows.push({
      jobber_visit_id: visitId,
      material_id: material.id,
      quantity_used: quantity,
      unit_cost_at_time: material.unit_cost,
    });
  }

  if (usageRows.length > 0) {
    const { error } = await supabaseServer
      .from("visit_material_usage")
      .upsert(usageRows, { onConflict: "jobber_visit_id,material_id" });

    if (error) {
      console.error(
        `saveVisitJobCostQuickEntry material usage failed for ${visitId}:`,
        error
      );
      return { error: `Couldn't save materials: ${error.message}` };
    }
  }

  const knownEquipmentIds = quickEquipment.map((item) => item.id);

  if (knownEquipmentIds.length > 0) {
    const checkedEquipmentIds = quickEquipment
      .filter((item) => formData.get(quickEquipmentFieldName(item.id)) === "1")
      .map((item) => item.id);

    const { error: deleteError } = await supabaseServer
      .from("visit_equipment_usage")
      .delete()
      .eq("jobber_visit_id", visitId)
      .in("equipment_id", knownEquipmentIds);

    if (deleteError) {
      console.error(
        `saveVisitJobCostQuickEntry equipment reset failed for ${visitId}:`,
        deleteError
      );
      return { error: `Couldn't update equipment: ${deleteError.message}` };
    } else if (checkedEquipmentIds.length > 0) {
      const { error: insertError } = await supabaseServer
        .from("visit_equipment_usage")
        .insert(
          checkedEquipmentIds.map((equipmentId) => ({
            jobber_visit_id: visitId,
            equipment_id: equipmentId,
          }))
        );

      if (insertError) {
        console.error(
          `saveVisitJobCostQuickEntry equipment save failed for ${visitId}:`,
          insertError
        );
        return { error: `Couldn't save equipment: ${insertError.message}` };
      }
    }
  }

  revalidatePath("/my-day");
  revalidatePath("/job-costs");

  return { error: null };
}

// Field capture counterpart to addVisitNote in
// customers/[id]/actions.ts — no visit picker needed here since the
// form is already scoped to one visit's card. Shares
// lib/visitNotes.ts's insertVisitNote/parsePhotoPathsField, so a note
// added from a phone in the field shows up identically to one added
// later from the office on the customer page. Requires jobber_client_id
// (not just the visit id) since visit_notes denormalizes it for the
// customer page's per-client query — passed through as a prop from the
// card, which already has it from the jobber_visits row. Called from
// VisitNoteForm.tsx (a client component), not a plain <form action>,
// both for the {error} return value (a plain form here swallowed
// failures into a server-only console.error, which from the field
// looked exactly like the Save button doing nothing) AND because photos
// are uploaded directly from the browser to storage before this action
// is ever called (lib/uploadVisitPhotosClient.ts) — this action only
// ever receives the resulting paths, keeping the request tiny
// regardless of how large or how many photos were attached.
export async function addVisitNoteFromMyDay(
  visitId: string,
  clientId: string,
  formData: FormData
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor || !visitId || !clientId) {
    return { error: "You must be signed in." };
  }

  const rawNote = formData.get("note");
  const note =
    typeof rawNote === "string" && rawNote.trim() ? rawNote.trim() : null;
  const photoPaths = parsePhotoPathsField(formData);

  const result = await insertVisitNote({
    jobberVisitId: visitId,
    jobberClientId: clientId,
    authorUserId: actor.id,
    note,
    photoPaths,
  });

  if (result.error) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "visit_note",
    entityId: visitId,
    entityLabel: note ?? `${photoPaths.length} photo(s)`,
    after: { note, photo_count: photoPaths.length },
  });

  revalidatePath("/my-day");
  revalidatePath(`/customers/${encodeURIComponent(clientId)}`);

  return { error: null };
}

// Texts the customer that the crew is on the way — the piece of Jobber's
// CarPlay app (schedule + navigate + on-my-way text) that doesn't need a
// native app at all, since the SMS send just needs a server call, not
// anything CarPlay-specific. Reuses the same Twilio account already wired
// up for internal lead alerts (lib/notifications.ts), just pointed at the
// customer instead of staff. Returns {error} rather than a plain form
// (same reasoning as addVisitNoteFromMyDay above) since a crew member
// tapping this needs to know if the text actually went out — a missing
// phone number or an unconfigured/failed Twilio send should look
// different from a successful send, not silently do nothing.
export async function sendOnWay(
  visitId: string,
  jobberClientId: string,
  customerName: string | null,
  etaMinutes: number
): Promise<{ error: string | null; sentAt: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in.", sentAt: null };
  }

  if (!visitId || !jobberClientId) {
    return { error: "Missing visit or customer.", sentAt: null };
  }

  if (!Number.isFinite(etaMinutes) || etaMinutes <= 0) {
    return { error: "Enter how many minutes away you are.", sentAt: null };
  }

  const { data: customer, error: lookupError } = await supabaseServer
    .from("customers")
    .select("phone")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (lookupError) {
    return { error: `Couldn't look up customer: ${lookupError.message}`, sentAt: null };
  }

  const phone = customer?.phone?.trim();

  if (!phone) {
    return { error: "No phone number on file for this customer.", sentAt: null };
  }

  // Fans out to any additional customer_contacts numbers flagged
  // receives_notifications (migration 060), alongside the primary phone
  // looked up above -- same helper the invoice send path uses.
  const { phones } = await getNotificationRecipients(jobberClientId, null, phone);
  const roundedEta = Math.round(etaMinutes);

  const results = await Promise.all(
    phones.map((toPhone) => sendOnMyWaySms(toPhone, customerName, jobberClientId, roundedEta))
  );
  const sent = results.some(Boolean);

  if (!sent) {
    return {
      error: "Text couldn't be sent — Twilio may not be configured. Check with an admin.",
      sentAt: null,
    };
  }

  const sentAt = new Date().toISOString();

  const { error: updateError } = await supabaseServer
    .from("jobber_visits")
    .update({ on_way_sent_at: sentAt })
    .eq("jobber_visit_id", visitId);

  if (updateError) {
    console.error(`sendOnWay: text sent but failed to record for ${visitId}:`, updateError);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit_on_way_sms",
    entityId: visitId,
    entityLabel: customerName ?? "Customer",
    after: { phone, sent_at: sentAt, eta_minutes: Math.round(etaMinutes) },
  });

  revalidatePath("/my-day");

  return { error: null, sentAt };
}

// A note saved on a phone with no signal, sent once it has signal again
// (its photos are already uploaded; photoPaths are their storage paths).
// If the same note already arrived (the phone lost signal before it heard
// back), it is not added a second time.
export async function addVisitNoteFromPhone(
  visitId: string,
  clientId: string,
  note: string | null,
  photoPaths: string[]
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor || !visitId || !clientId) {
    return { error: "You must be signed in." };
  }

  const cleanNote = note && note.trim() ? note.trim() : null;
  const paths = photoPaths.filter((path) => typeof path === "string" && path.length > 0);

  const { data: existing } = await supabaseServer
    .from("visit_notes")
    .select("note, photo_paths")
    .eq("jobber_visit_id", visitId)
    .eq("author_user_id", actor.id);

  const duplicate = (existing ?? []).some((row) => {
    const rowPaths = (row.photo_paths as string[] | null) ?? [];
    return (
      ((row.note as string | null) ?? null) === cleanNote &&
      rowPaths.length === paths.length &&
      rowPaths.every((path, index) => path === paths[index])
    );
  });

  if (duplicate) return { error: null };

  const result = await insertVisitNote({
    jobberVisitId: visitId,
    jobberClientId: clientId,
    authorUserId: actor.id,
    note: cleanNote,
    photoPaths: paths,
  });

  if (result.error) return { error: result.error };

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "visit_note",
    entityId: visitId,
    entityLabel: cleanNote ?? `${paths.length} photo(s)`,
    after: { note: cleanNote, photo_count: paths.length, saved_offline: true },
  });

  revalidatePath("/my-day");
  revalidatePath(`/customers/${encodeURIComponent(clientId)}`);

  return { error: null };
}
