"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser, requireAdmin } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { createVacationHold, endVacationHold } from "@/lib/vacationHolds";
import { issueRefund } from "@/lib/refunds";
import type { RefundReason } from "@/lib/refundLogic";
import {
  insertVisitNote,
  parsePhotoPathsField,
  removeVisitNotePhoto,
  updateVisitNote,
  deleteVisitNote,
} from "@/lib/visitNotes";
import { removeJobberJobNotePhoto } from "@/lib/jobberJobNotes";
import {
  getOrCreateEnrollmentToken,
  setAutopayEnabled,
  setAutopaySchedule,
} from "@/lib/autopay";
import {
  describeAutopaySchedule,
  isAutopayTiming,
  type AutopaySchedule,
} from "@/lib/autopayTiming";
import { syncSingleCustomer } from "@/lib/jobberWebhookProcessor";
import { logContactHistory } from "@/lib/contactHistory";
import { emailAutopayLink } from "@/lib/nativeMigration";
import { saveCustomerTags } from "@/lib/customerTags";
import {
  addContact,
  deleteContact,
  updateContact,
} from "@/lib/customerContacts";
import { addAddress, deleteAddress } from "@/lib/customerAddresses";
import { validateAddress } from "@/lib/addressValidation";
import { normalizePhone } from "@/lib/matching";
import { sendUpdateCardLink } from "@/lib/updateCardLink";
import {
  resendInvoice,
  type ResendInvoiceResult,
  markInvoicePaidManually,
  type MarkInvoicePaidManuallyResult,
  chargeInvoiceManually,
  type ChargeInvoiceManuallyResult,
} from "../../invoices/actions";
import { isReferralSource } from "@/lib/referralSource";
import { isChurnReason } from "@/lib/deactivation";

function cleanText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed ? trimmed : null;
}

function cleanNumber(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

export async function updateCustomerProfile(
  jobberClientId: string,
  formData: FormData
): Promise<void> {
  const actor = await getCurrentUser();

  // TurfSizeField.tsx renders either the range <select> or the exact
  // <input>, never both at once — whichever field the DOM didn't render
  // simply isn't present in formData, which naturally clears the other
  // column here. That's intentional: switching a property from "Exact"
  // to a preset range (or back) replaces the old value rather than
  // leaving stale data in the column the form isn't showing anymore.
  // Same "only the source that's actually selected gets a value, every
  // other conditional field clears" reasoning as turf_size_sqft/range
  // above -- ReferralSourceField only renders the sub-field matching the
  // selected referral_source, so a stale referred_by_customer_id or
  // referral_campaign_id from a previous save must be explicitly cleared
  // here rather than left in place when the source changes.
  const referralSourceRaw = cleanText(formData.get("referral_source"));
  const referralSource = (await isReferralSource(referralSourceRaw))
    ? referralSourceRaw
    : null;
  const referredByCustomerId =
    referralSource === "referral"
      ? cleanText(formData.get("referred_by_customer_id"))
      : null;
  const referralCampaignId =
    referralSource === "qr_code"
      ? cleanText(formData.get("referral_campaign_id"))
      : null;

  const { data: before } = await supabaseServer
    .from("customers")
    .select(
      "full_name, turf_size_sqft, turf_size_range, gate_code, pet_count, pet_names, odor_level, subscription_plan, service_instructions, referral_source, referred_by_customer_id, referral_campaign_id, gallery_consent, gallery_consent_at, notifications_opted_out"
    )
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  // Standard unchecked-checkbox-omits-the-field HTML behavior -- present
  // ("on") means checked. gallery_consent_at records when consent was
  // last actually given: a re-save while already consenting keeps the
  // original timestamp rather than bumping it on every unrelated profile
  // edit; unchecking clears both, so a later re-check reads as a fresh
  // consent with its own timestamp (same reasoning migration
  // 053_add_lead_sms_consent.sql's sms_consent/sms_consent_at pair keeps
  // real evidence of when consent happened, not just that it currently
  // is true).
  const galleryConsent = formData.get("gallery_consent") === "on";
  const galleryConsentAt = galleryConsent
    ? before?.gallery_consent
      ? before.gallery_consent_at
      : new Date().toISOString()
    : null;

  // Same unchecked-checkbox-omits-the-field behavior as gallery_consent
  // above -- present ("on") means opted out. See migration
  // 084_add_customer_notifications_opted_out.sql and the file-header
  // comment in lib/notifications.ts for what this actually gates.
  const notificationsOptedOut = formData.get("notifications_opted_out") === "on";

  const updates = {
    turf_size_sqft: cleanNumber(formData.get("turf_size_sqft")),
    turf_size_range: cleanText(formData.get("turf_size_range")),
    gate_code: cleanText(formData.get("gate_code")),
    pet_count: cleanNumber(formData.get("pet_count")),
    pet_names: cleanText(formData.get("pet_names")),
    odor_level: cleanText(formData.get("odor_level")),
    subscription_plan: cleanText(formData.get("subscription_plan")),
    service_instructions: cleanText(formData.get("service_instructions")),
    referral_source: referralSource,
    referred_by_customer_id: referredByCustomerId,
    referral_campaign_id: referralCampaignId,
    gallery_consent: galleryConsent,
    gallery_consent_at: galleryConsentAt,
    notifications_opted_out: notificationsOptedOut,
  };

  const { error } = await supabaseServer
    .from("customers")
    .update(updates)
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    throw new Error(`Failed to update customer profile: ${error.message}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: before?.full_name ?? null,
    before,
    after: { ...updates, full_name: before?.full_name ?? null },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// The old free-text "Internal Notes" field, split out of
// updateCustomerProfile above and moved into its own small form in the
// new Notes section — general/standing notes about the property that
// aren't about any one visit (e.g. "prefers text over email"), as
// opposed to the per-visit notes+photos captured by addVisitNote below.
export async function updateGeneralNotes(
  jobberClientId: string,
  formData: FormData
): Promise<void> {
  const actor = await getCurrentUser();
  const notes = cleanText(formData.get("notes"));

  const { data: before } = await supabaseServer
    .from("customers")
    .select("full_name, notes")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  const { error } = await supabaseServer
    .from("customers")
    .update({ notes })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    throw new Error(`Failed to update customer notes: ${error.message}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: before?.full_name ?? null,
    before,
    after: { notes, full_name: before?.full_name ?? null },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// Manually-logged phone call, added from the customer page's Contact
// History section (lib/contactHistory.ts) — there's no telephony
// integration in this app, so a call is only ever recorded after the
// fact by whoever took/made it, typing up a quick summary. Uses
// logContactHistory directly rather than going through
// lib/notifications.ts (which is for actual outbound sends) since a
// call was already conducted through some other channel entirely
// (a phone).
export async function logPhoneCall(
  jobberClientId: string,
  formData: FormData
): Promise<void> {
  const actor = await getCurrentUser();

  if (!actor) {
    throw new Error("You must be signed in.");
  }

  const direction = formData.get("direction") === "inbound" ? "inbound" : "outbound";
  const summary = cleanText(formData.get("summary"));

  if (!summary) {
    // Same "just skip it" tolerance as updateGeneralNotes saving an empty
    // textarea -- a blank submit isn't worth a thrown error on a plain
    // <form action>, which has nowhere inline to show one anyway.
    return;
  }

  await logContactHistory({
    jobberClientId,
    channel: "call",
    direction,
    subject: direction === "inbound" ? "Incoming Call" : "Outgoing Call",
    summary,
    createdByUserId: actor.id,
    createdByName: actor.name,
  });

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "contact_history_call",
    entityId: jobberClientId,
    entityLabel: summary,
    after: { direction, summary },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// Per-visit note + photos, added from the customer page (office staff,
// picking which past visit this is about) — see my-day/actions.ts's
// addVisitNoteFromMyDay for the field-capture counterpart, which skips
// the visit picker since My Day already knows which visit the card is
// for. Both share lib/visitNotes.ts's insertVisitNote/parsePhotoPathsField.
// Called from AddVisitNoteForm.tsx (a client component, not a plain
// <form action>) specifically so the {error} return value has somewhere
// to go, AND because photos are uploaded directly from the browser to
// storage before this action is ever called (see
// lib/uploadVisitPhotosClient.ts) — this action only ever receives the
// resulting paths, never raw file bytes, so it stays a tiny request well
// under Vercel's Serverless Function body limit no matter how large or
// how many photos were attached.
export async function addVisitNote(
  jobberClientId: string,
  formData: FormData
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const jobberVisitId = cleanText(formData.get("jobber_visit_id"));
  const note = cleanText(formData.get("note"));
  const photoPaths = parsePhotoPathsField(formData);

  if (!jobberVisitId) {
    return { error: "Choose which visit this note is about." };
  }

  const result = await insertVisitNote({
    jobberVisitId,
    jobberClientId,
    authorUserId: actor?.id ?? null,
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
    entityId: jobberVisitId,
    entityLabel: note ?? `${photoPaths.length} photo(s)`,
    after: { note, photo_count: photoPaths.length },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Bound with (jobberClientId, noteId) via .bind() in the page before
// being handed to PhotoGrid as its onRemove prop — PhotoGrid only ever
// supplies the photoPath, the last argument. Lets office staff pull a
// single photo that got logged against the wrong customer/visit without
// touching the note's text or its other photos.
export async function removeVisitPhoto(
  jobberClientId: string,
  noteId: string,
  photoPath: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await removeVisitNotePhoto(noteId, photoPath);

  if (result.error) {
    return result;
  }

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "visit_note_photo",
    entityId: noteId,
    entityLabel: photoPath,
    before: { photo_path: photoPath },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Admin-only (Ryan's explicit request): fixes a note's text and/or adds
// photos to it after the fact -- e.g. a note saved with no photos, where
// the follow-up "just add the photos" attempt landed on the wrong visit
// entirely because AddVisitNoteForm's visit picker used to snap back to
// the next upcoming visit after every save (see that file's own fix).
// requireAdmin throws (caught below, turned into the same {error} shape
// every other action here returns) rather than silently no-op'ing, since
// this is reachable directly as a Server Action call, not just via a
// button a non-admin would never see.
export async function updateVisitNoteText(
  jobberClientId: string,
  noteId: string,
  formData: FormData
): Promise<{ error: string | null }> {
  let actor;
  try {
    actor = await requireAdmin();
  } catch {
    return { error: "Only admins can edit visit notes." };
  }

  const note = cleanText(formData.get("note"));
  const addPhotoPaths = parsePhotoPathsField(formData);

  const result = await updateVisitNote(noteId, { note, addPhotoPaths });

  if (result.error) {
    return result;
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit_note",
    entityId: noteId,
    entityLabel: note ?? `+${addPhotoPaths.length} photo(s)`,
    after: { note, added_photo_count: addPhotoPaths.length },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Admin-only whole-note delete -- for a note/photos attached to
// completely the wrong visit, where updateVisitNoteText above can't help
// since jobber_visit_id itself isn't editable (the note would need to
// move to a different visit's group). Delete and re-add against the
// right visit is the supported fix for that case.
export async function deleteVisitNoteAction(
  jobberClientId: string,
  noteId: string
): Promise<{ error: string | null }> {
  let actor;
  try {
    actor = await requireAdmin();
  } catch {
    return { error: "Only admins can delete visit notes." };
  }

  const result = await deleteVisitNote(noteId);

  if (result.error) {
    return result;
  }

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "visit_note",
    entityId: noteId,
    entityLabel: "Visit note deleted",
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Jobber has no concept of a "primary" or "current" property -- when a
// customer moves and staff add a new property in Jobber instead of
// editing the old one in place, both stay on the client's record with
// no signal for which one is current. This lets staff pick, from the
// property list already rendered on this page (see getCustomer's
// clientProperties query), which one the customer card and any
// get-directions link should use. propertyId is null to clear the
// override and fall back to the default (first usable property).
export async function setCurrentProperty(
  jobberClientId: string,
  propertyId: string | null
): Promise<void> {
  const actor = await getCurrentUser();

  const { data: before } = await supabaseServer
    .from("customers")
    .select("full_name, current_property_id, source")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  const { error } = await supabaseServer
    .from("customers")
    .update({ current_property_id: propertyId })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    throw new Error(`Failed to update current property: ${error.message}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: before?.full_name ?? null,
    before: { current_property_id: before?.current_property_id ?? null },
    after: { current_property_id: propertyId },
  });

  // Re-derive address_line_1/city/state/postal_code/lat/lng from Jobber
  // right away using the new override, so the schedule/my-day/directions
  // links reflect the change immediately instead of waiting for the next
  // scheduled customer sync.
  //
  // Jobber cutover (2026-09): this is an app-initiated pull, not a Jobber
  // push, so disabling the sync-customers cron/webhook processing doesn't
  // stop it on its own. A migrated ('native') customer's address is this
  // app's own data now -- pulling from Jobber here would silently
  // overwrite it with Jobber's stale snapshot the moment staff pick a
  // property, so skip the sync entirely for native customers.
  if (before?.source !== "native") {
    try {
      await syncSingleCustomer(jobberClientId);
    } catch (syncError) {
      console.error(
        `Current property saved, but re-syncing the address failed for ${jobberClientId}:`,
        syncError
      );
    }
  }

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// Staff-facing counterpart to the portal's self-serve autopay flow
// (app/portal/autopay/actions.ts) -- for customers who won't log into
// the portal. Creates (or reuses) an unguessable enrollment_token so
// staff can copy /autopay/[token] and send it however they normally
// reach this customer (text, email, read it over the phone). Doesn't
// itself save a card -- the customer does that by opening the link.
export async function generateAutopayLink(jobberClientId: string): Promise<void> {
  const actor = await getCurrentUser();
  const result = await getOrCreateEnrollmentToken(jobberClientId);

  if (!result.ok) {
    throw new Error(`Failed to generate autopay link: ${result.error}`);
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "autopay_enrollment_link",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// Emails the customer their autopay setup link. A deliberate staff send,
// so it goes out even when the customer is opted out of automated messages.
export async function emailAutopayLinkToCustomer(
  jobberClientId: string
): Promise<{ error: string | null; email?: string }> {
  const actor = await getCurrentUser();

  if (!actor) return { error: "You must be signed in." };

  const result = await emailAutopayLink({ jobberClientId, actorName: actor.name });

  if (!result.ok) return { error: result.error };

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "autopay_enrollment_link_email",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null, email: result.email };
}

// Staff override -- turn a customer's autopay on/off without going
// through either enrollment flow (e.g. a customer calls and asks to
// pause it, or wants it back on and their card is still on file).
export async function toggleAutopay(
  jobberClientId: string,
  enabled: boolean
): Promise<void> {
  const actor = await getCurrentUser();
  const result = await setAutopayEnabled(jobberClientId, enabled);

  if (!result.ok) {
    throw new Error(`Failed to update autopay: ${result.error}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "autopay_enrollment",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
    after: { autopay_enabled: enabled },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}

// "When to charge" for a customer's autopay (migration 105) -- as soon
// as invoiced (the default), on a set day of the month, or a set number
// of days after each invoice. Applies to invoices sent from now on and
// to any still-open invoice that hasn't had a charge attempted yet (the
// daily cron reads the schedule fresh each morning).
export async function updateAutopaySchedule(
  jobberClientId: string,
  input: { timing: string; dayOfMonth: number | null; delayDays: number | null }
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (!isAutopayTiming(input.timing)) {
    return { error: "Pick when the card should be charged." };
  }

  const schedule: AutopaySchedule = {
    timing: input.timing,
    dayOfMonth: null,
    delayDays: null,
  };

  if (input.timing === "day_of_month") {
    const day = input.dayOfMonth;

    if (day === null || !Number.isInteger(day) || day < 1 || day > 28) {
      return { error: "Day of the month must be a whole number from 1 to 28." };
    }

    schedule.dayOfMonth = day;
  }

  if (input.timing === "days_after_invoice") {
    const days = input.delayDays;

    if (days === null || !Number.isInteger(days) || days < 1 || days > 60) {
      return { error: "Number of days must be a whole number from 1 to 60." };
    }

    schedule.delayDays = days;
  }

  const result = await setAutopaySchedule(jobberClientId, schedule);

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "autopay_enrollment",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
    note: `Card is now charged ${describeAutopaySchedule(schedule)}.`,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Ryan (2026-10-11): "I want to find a way to mark as permanently
// canceled so they don't show on customer map, or any list of
// customers I pull." (Courtney Holzberger moved to Washington.)
//
// Deliberately a flag on `customers` itself (migration 092) rather than
// another customer_intelligence_exclusions row -- that table is about
// where someone sits in the Reactivation/Deactivation outreach
// workflows, not whether they're a real customer any more. This is the
// one place every "all customers" list (app/(platform)/customers,
// app/(platform)/map) filters on, with no join needed.
export async function setCustomerPermanentlyCanceled(
  jobberClientId: string,
  reason: string
): Promise<void> {
  if (!isChurnReason(reason)) {
    throw new Error(`"${reason}" isn't a recognized cancellation reason.`);
  }

  const actor = await requireAdmin();
  const nowIso = new Date().toISOString();

  const { error } = await supabaseServer
    .from("customers")
    .update({
      permanently_canceled_at: nowIso,
      permanently_canceled_reason: reason,
    })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    throw new Error(`Failed to mark customer permanently canceled: ${error.message}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer_permanently_canceled",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
    after: { permanently_canceled_at: nowIso, permanently_canceled_reason: reason },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/customers");
  revalidatePath("/map");
}

// Undo -- for a mis-click, or a customer who comes back (moved away
// and then moved back, decided not to cancel after all, etc.). Clears
// both columns so the customer reappears on every list that filters on
// permanently_canceled_at immediately.
export async function restoreCustomer(jobberClientId: string): Promise<void> {
  const actor = await requireAdmin();

  const { error } = await supabaseServer
    .from("customers")
    .update({
      permanently_canceled_at: null,
      permanently_canceled_reason: null,
    })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    throw new Error(`Failed to restore customer: ${error.message}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer_permanently_canceled",
    entityId: jobberClientId,
    entityLabel: jobberClientId,
    after: { permanently_canceled_at: null, permanently_canceled_reason: null },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/customers");
  revalidatePath("/map");
}

// Additional contacts (migration 060_add_customer_contacts.sql) --
// Ryan's request for customers with a second cell number, a spouse, or a
// property manager the single customers.email/phone columns had no room
// for. Called from CustomerContactsSection.tsx, a client component (not
// a plain <form action>) so a bad submit or delete has somewhere inline
// to show an error rather than a silent no-op.
export async function addCustomerContact(
  jobberClientId: string,
  params: {
    label: string | null;
    contactName: string | null;
    email: string | null;
    phone: string | null;
    receivesNotifications: boolean;
  }
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await addContact({ jobberClientId, ...params });

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "customer_contact",
    entityId: jobberClientId,
    entityLabel: params.contactName || params.label || params.email || params.phone,
    after: params,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// receivesNotifications is the only field a saved contact needs to
// change after the fact today -- fixing a mistyped phone/email is a
// delete-and-re-add (see CustomerContactsSection.tsx), which keeps this
// action, and the UI driving it, simple.
export async function toggleCustomerContactNotifications(
  jobberClientId: string,
  contactId: string,
  current: {
    label: string | null;
    contactName: string | null;
    email: string | null;
    phone: string | null;
  },
  receivesNotifications: boolean
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await updateContact(contactId, {
    ...current,
    receivesNotifications,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer_contact",
    entityId: contactId,
    entityLabel: current.contactName || current.label,
    after: { receives_notifications: receivesNotifications },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

export async function deleteCustomerContact(
  jobberClientId: string,
  contactId: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await deleteContact(contactId);

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "customer_contact",
    entityId: contactId,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Same shape as addCustomerContact/deleteCustomerContact above, for
// lib/customerAddresses.ts instead -- see that file and migration 079
// for why this stays reference-only rather than touching
// customers.address_line_1/latitude/longitude.
export async function addCustomerAddress(
  jobberClientId: string,
  params: {
    label: string | null;
    addressLine1: string;
    addressLine2: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  }
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await addAddress({ jobberClientId, ...params });

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "customer_address",
    entityId: jobberClientId,
    entityLabel: params.label || params.addressLine1,
    after: params,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

export async function deleteCustomerAddress(
  jobberClientId: string,
  addressId: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await deleteAddress(addressId);

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "customer_address",
    entityId: addressId,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Edits customers.address_line_1/address_line_2/city/state/postal_code/
// latitude/longitude directly -- the PRIMARY address, as opposed to the
// reference-only entries above from lib/customerAddresses.ts. This is the
// address My Day's navigation links and driving-distance/duration
// calculation actually read (see app/(platform)/my-day/page.tsx), and
// what feeds the "Properties" card on this page (page.tsx builds
// clientProperties straight from these columns). There was previously no
// staff-facing way to set this after a customer already existed -- Ryan
// (2026-10-22) hit this with Audra Hill, whose address he'd only added via
// the "Additional Addresses" feature above, which deliberately never
// touches these columns. Before the 2026-09 Jobber cutover, editing these
// directly would have been unsafe (a background CLIENT_UPDATE sync could
// silently overwrite them); now that lib/jobberWebhookProcessor.ts treats
// CLIENT_UPDATE as a no-op ("Jobber no longer writes customers/jobs/visits
// into this app"), that risk is gone. Geocodes via lib/addressValidation.ts,
// same pattern as lib/nativeCustomers.ts uses at customer-creation time --
// fails soft to null lat/lng if GOOGLE_ADDRESS_VALIDATION_API_KEY isn't
// set, which is fine since My Day's distance calc also falls back to
// routing by the address string itself when coordinates are missing.
export async function updateCustomerPrimaryAddress(
  jobberClientId: string,
  params: {
    addressLine1: string;
    addressLine2: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  }
): Promise<{ error: string | null }> {
  if (!params.addressLine1.trim()) {
    return { error: "Enter a street address." };
  }

  const actor = await getCurrentUser();

  const validation = await validateAddress({
    addressLine: params.addressLine1,
    city: params.city,
    state: params.state,
    zip: params.postalCode,
  });

  const latitude = validation?.latitude ?? null;
  const longitude = validation?.longitude ?? null;
  const geoStatus =
    latitude !== null && longitude !== null ? "native_validated" : null;

  const { error } = await supabaseServer
    .from("customers")
    .update({
      address_line_1: params.addressLine1,
      address_line_2: params.addressLine2,
      city: params.city,
      state: params.state,
      postal_code: params.postalCode,
      country: "US",
      latitude,
      longitude,
      geo_status: geoStatus,
    })
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    return { error: error.message };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: params.addressLine1,
    after: params,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/my-day");

  return { error: null };
}

// Same idea as removeVisitPhoto above, for a photo in the "Imported from
// Jobber" block instead of a visit note.
export async function removeImportedJobNotePhoto(
  jobberClientId: string,
  noteId: string,
  photoPath: string
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  const result = await removeJobberJobNotePhoto(noteId, photoPath);

  if (result.error) {
    return result;
  }

  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "jobber_job_note_photo",
    entityId: noteId,
    entityLabel: photoPath,
    before: { photo_path: photoPath },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null };
}

// Thin wrapper around invoices/actions.ts's resendInvoice -- Ryan's
// request to be able to resend a native invoice right from the
// customer's own page, rather than only from /invoices. Re-sending
// itself lives in that file since it needs the same PDF/email/SMS
// machinery createNativeInvoiceForVisit already has; this just adds the
// customer-page revalidation so the "Resent" state shows up immediately.
export async function resendCustomerInvoice(
  jobberClientId: string,
  invoiceId: string
): Promise<ResendInvoiceResult> {
  const result = await resendInvoice(invoiceId);

  if (!result.error) {
    revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  }

  return result;
}

// Same thin-wrapper pattern as resendCustomerInvoice above, for the "paid
// in cash" escape hatch (invoices/actions.ts's markInvoicePaidManually)
// -- just adds the customer-page revalidation so the invoice's status
// badge flips to Paid immediately without a manual refresh.
export async function markCustomerInvoicePaidManually(
  jobberClientId: string,
  invoiceId: string,
  method: string
): Promise<MarkInvoicePaidManuallyResult> {
  const result = await markInvoicePaidManually(invoiceId, method);

  if (!result.error) {
    revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  }

  return result;
}

// Same thin-wrapper pattern as resendCustomerInvoice/
// markCustomerInvoicePaidManually above, for the "charge the saved
// autopay card right now" escape hatch (invoices/actions.ts's
// chargeInvoiceManually) -- adds the customer-page revalidation so a
// successful charge's eventual "paid" status (set by the Stripe webhook,
// not this call itself) shows up without a manual refresh.
export async function chargeCustomerInvoiceManually(
  jobberClientId: string,
  invoiceId: string
): Promise<ChargeInvoiceManuallyResult> {
  const result = await chargeInvoiceManually(invoiceId);

  if (!result.error) {
    revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  }

  return result;
}

export type RefundCustomerPaymentResult =
  | { error: string }
  | { error: null; refundedAmount: number; fullyRefunded: boolean };

// Refunds a card/ACH payment this app took through its own Stripe account.
// Admin and manager only. The payment is identified by its mirror id in
// jobber_payments ("native-payment-<PaymentIntent id>"); Jobber-processed
// payments can't be refunded from here.
export async function refundCustomerPayment(
  jobberClientId: string,
  paymentRecordId: string,
  amountDollars: number,
  reason: RefundReason,
  note: string
): Promise<RefundCustomerPaymentResult> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (actor.role !== "admin" && actor.role !== "manager") {
    return { error: "Only an admin or manager can issue refunds." };
  }

  if (!paymentRecordId.startsWith("native-payment-")) {
    return { error: "This payment was taken through Jobber. Refund it in Jobber." };
  }

  const paymentIntentId = paymentRecordId.slice("native-payment-".length);

  const { data: paymentRecord } = await supabaseServer
    .from("jobber_payments")
    .select("jobber_client_id, amount")
    .eq("jobber_payment_id", paymentRecordId)
    .maybeSingle();

  if (!paymentRecord || paymentRecord.jobber_client_id !== jobberClientId) {
    return { error: "That payment doesn't belong to this customer." };
  }

  const result = await issueRefund({
    paymentIntentId,
    amountDollars,
    reason,
    note: note.trim() || null,
    actorName: actor.name,
  });

  if (result.error !== null) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "payment",
    entityId: paymentIntentId,
    entityLabel: `Refund of ${result.refundedAmount.toFixed(2)}`,
    after: {
      refunded_amount: result.refundedAmount,
      fully_refunded: result.fullyRefunded,
      reason,
      note: note.trim() || null,
    },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/invoices");
  revalidatePath("/revenue");
  revalidatePath("/transactions");

  return {
    error: null,
    refundedAmount: result.refundedAmount,
    fullyRefunded: result.fullyRefunded,
  };
}


// Tags on the customer (migration 139). Anyone but crew-only staff can
// change them.
export async function updateCustomerTags(
  jobberClientId: string,
  tags: string[]
): Promise<{ error: string | null; tags: string[] }> {
  const actor = await getCurrentUser();

  if (!actor || actor.role === "staff") {
    return { error: "Only an admin or manager can change tags.", tags };
  }

  const result = await saveCustomerTags(jobberClientId, tags);

  if (!result.ok) return { error: result.error, tags };

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer_tags",
    entityId: jobberClientId,
    entityLabel: result.tags.length ? `Tags: ${result.tags.join(", ")}` : "Tags cleared",
    after: { tags: result.tags.join(", ") },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/customers");
  revalidatePath("/my-day");

  return { error: null, tags: result.tags };
}

// Vacation hold (migration 140): see lib/vacationHolds.ts.
export async function addVacationHold(
  jobberClientId: string,
  input: { startDate: string; endDate: string; reason: string }
): Promise<{ error: string | null; message: string | null }> {
  const actor = await getCurrentUser();

  if (!actor || actor.role === "staff") {
    return { error: "Only an admin or manager can put a customer on hold.", message: null };
  }

  const result = await createVacationHold({
    jobberClientId,
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason,
    createdByName: actor.name,
  });

  if (!result.ok) return { error: result.error, message: null };

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "customer_hold",
    entityId: result.value.id,
    entityLabel: `Vacation hold ${result.value.startDate} to ${result.value.endDate}`,
    after: {
      jobber_client_id: jobberClientId,
      start_date: result.value.startDate,
      end_date: result.value.endDate,
      reason: result.value.reason,
      visits_removed: result.value.visitsRemoved,
    },
  });

  revalidateHoldPages(jobberClientId);

  const n = result.value.visitsRemoved;
  return {
    error: null,
    message: n === 0 ? "Hold saved. No visits were scheduled in that window." : `Hold saved. ${n} visit${n === 1 ? "" : "s"} removed.`,
  };
}

export async function endVacationHoldAction(
  jobberClientId: string,
  holdId: string
): Promise<{ error: string | null; message: string | null }> {
  const actor = await getCurrentUser();

  if (!actor || actor.role === "staff") {
    return { error: "Only an admin or manager can end a hold.", message: null };
  }

  const result = await endVacationHold(holdId);
  if (!result.ok) return { error: result.error, message: null };

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer_hold",
    entityId: holdId,
    entityLabel: "Vacation hold ended early",
    before: { start_date: result.value.hold.startDate, end_date: result.value.hold.endDate },
    after: { visits_restored: result.value.visitsRestored },
  });

  revalidateHoldPages(jobberClientId);

  const n = result.value.visitsRestored;
  return {
    error: null,
    message: n === 0 ? "Hold ended." : `Hold ended. ${n} visit${n === 1 ? "" : "s"} put back on the schedule.`,
  };
}

function revalidateHoldPages(jobberClientId: string) {
  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/customers");
  revalidatePath("/schedule");
  revalidatePath("/my-day");
}

// Contact Information > "Edit Name, Email & Phone" (Ryan, 2026-12-15:
// there was no way to fix or add a customer's main phone, email or name
// after the record was made -- only extra contacts). Email and phone
// are checked loosely; either can be cleared.
export async function updateCustomerContactBasics(
  jobberClientId: string,
  params: {
    firstName: string;
    lastName: string | null;
    companyName: string | null;
    email: string | null;
    phone: string | null;
  }
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const firstName = params.firstName.trim();
  const lastName = params.lastName?.trim() || null;
  const companyName = params.companyName?.trim() || null;
  const email = params.email?.trim().toLowerCase() || null;
  const phone = params.phone?.trim() || null;

  if (!firstName && !companyName) {
    return { error: "Enter a first name or a company name." };
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "That email doesn't look right." };
  }

  if (phone && !normalizePhone(phone)) {
    return { error: "Enter a 10-digit phone number." };
  }

  const fullName = [firstName, lastName].filter(Boolean).join(" ") || companyName;

  const { data: before } = await supabaseServer
    .from("customers")
    .select("first_name, last_name, full_name, company_name, email, phone")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  const updates = {
    first_name: firstName || null,
    last_name: lastName,
    full_name: fullName,
    company_name: companyName,
    email,
    phone,
  };

  const { error } = await supabaseServer
    .from("customers")
    .update(updates)
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    return { error: error.message };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: fullName,
    before,
    after: updates,
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/customers");
  revalidatePath("/my-day");

  return { error: null };
}

// Autopay box > "Send link to update card" (card or bank account on file
// that stopped working). See lib/updateCardLink.ts.
export async function sendUpdateCardLinkToCustomer(
  jobberClientId: string,
  channel: "email" | "text" | "both"
): Promise<{ error: string | null; sentTo?: string[] }> {
  const actor = await getCurrentUser();

  if (!actor) return { error: "You must be signed in." };

  const result = await sendUpdateCardLink({ jobberClientId, channel, actorName: actor.name });

  if (!result.ok) return { error: result.error };

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "autopay_update_card_link",
    entityId: jobberClientId,
    entityLabel: `Update card link sent (${channel})`,
    after: { sent_to: result.sentTo.join(", ") },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);

  return { error: null, sentTo: result.sentTo };
}
