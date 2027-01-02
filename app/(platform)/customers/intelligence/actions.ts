"use server";

import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/auditLog";
import { requireCan } from "@/lib/access";
import { supabaseServer } from "@/lib/supabase-server";
import { isChurnReason } from "@/lib/deactivation";
import { isReactivationStatus, nextReactivationState, type ReactivationStatus } from "@/lib/reactivation";

// Shared by the Reactivation Pipeline (ReactivationColumn.tsx) and the
// Deactivation section's "Save" form (ExclusionSaveForm.tsx) — both just log a reason against a customer
// under a different exclusion_type, so one action and one shared
// CHURN_REASONS list (see lib/deactivation.ts) keeps them from
// drifting into two different reason vocabularies again.
//
// Pulled into its own module-level "use server" file (rather than an
// inline action inside page.tsx) specifically so ExclusionSaveForm.tsx
// — a client component — can import and call it directly via
// useTransition, instead of relying on a bare <form action={...}>'s
// implicit post-submit refresh, which wasn't reliably updating the
// list without a manual page reload.
export async function saveExclusionReason(formData: FormData) {
  await requireCan("intelligence");
  const jobberClientId = String(
    formData.get("jobber_client_id") ?? "",
  ).trim();
  const exclusionType = String(formData.get("exclusion_type") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  const allowedTypes = new Set(["reactivation", "deactivation"]);

  if (
    !jobberClientId ||
    !allowedTypes.has(exclusionType) ||
    !isChurnReason(reason)
  ) {
    return;
  }

  const { error } = await supabaseServer
    .from("customer_intelligence_exclusions")
    .upsert(
      {
        jobber_client_id: jobberClientId,
        exclusion_type: exclusionType,
        reason,
        excluded_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "jobber_client_id,exclusion_type",
        ignoreDuplicates: false,
      },
    );

  if (error) {
    throw new Error(`Could not save this customer's status: ${error.message}`);
  }

  revalidatePath("/customers/intelligence");
}

// Where outreach to one customer stands: emailed, texted, reach out again in
// 3 or 6 months, scheduled, not interested or removed. Also called after an
// email or text sent from the pipeline goes out.
export async function setOutreachStatus(customerId: string, status: ReactivationStatus): Promise<void> {
  await requireCan("intelligence");
  if (!customerId || !isReactivationStatus(status)) throw new Error("Pick a status.");

  const { data: customer, error: readError } = await supabaseServer
    .from("customers")
    .select("reactivation_contact_attempts, reactivation_last_contacted_at, reactivation_recontact_interval")
    .eq("id", customerId)
    .single();
  if (readError) throw new Error(readError.message);

  const interval = customer.reactivation_recontact_interval;
  const next = nextReactivationState(
    {
      lastContactedAt: customer.reactivation_last_contacted_at,
      contactAttempts: customer.reactivation_contact_attempts ?? 0,
      recontactInterval: interval === "3mo" || interval === "6mo" ? interval : null,
    },
    status,
    new Date(),
  );

  const { error } = await supabaseServer
    .from("customers")
    .update({
      reactivation_status: next.status,
      reactivation_last_contacted_at: next.lastContactedAt,
      reactivation_next_follow_up_at: next.nextFollowUpAt,
      reactivation_contact_attempts: next.contactAttempts,
      reactivation_recontact_interval: next.recontactInterval,
    })
    .eq("id", customerId);
  if (error) throw new Error(error.message);

  revalidatePath("/customers/intelligence");
}

// Changes a cancellation reason already logged, or with null removes it so
// the customer goes back to being reviewed (Ryan, 2026-12-28).
export async function changeCancelReason(jobberClientId: string, reason: string | null): Promise<void> {
  const actor = await requireCan("intelligence");
  if (!jobberClientId || (reason !== null && !isChurnReason(reason))) throw new Error("Pick a reason.");

  const { data: before, error: readError } = await supabaseServer
    .from("customer_intelligence_exclusions")
    .select("reason")
    .eq("jobber_client_id", jobberClientId)
    .eq("exclusion_type", "deactivation")
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  if (reason === null) {
    const { error } = await supabaseServer
      .from("customer_intelligence_exclusions")
      .delete()
      .eq("jobber_client_id", jobberClientId)
      .eq("exclusion_type", "deactivation");
    if (error) throw new Error(error.message);
  } else {
    const formData = new FormData();
    formData.set("jobber_client_id", jobberClientId);
    formData.set("exclusion_type", "deactivation");
    formData.set("reason", reason);
    await saveExclusionReason(formData);

    // Keep the customer's page saying the same thing. "Still active"
    // isn't a reason to be permanently canceled, so that's left alone.
    if (reason !== "not_a_cancel") {
      const { error } = await supabaseServer
        .from("customers")
        .update({ permanently_canceled_reason: reason })
        .eq("jobber_client_id", jobberClientId)
        .not("permanently_canceled_at", "is", null);
      if (error) throw new Error(error.message);
    }
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: jobberClientId,
    entityLabel: "Cancellation reason",
    before: { cancellation_reason: before?.reason ?? null },
    after: { cancellation_reason: reason },
  });

  revalidatePath("/customers/intelligence");
  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
}
