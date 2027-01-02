"use server";

// SMS counterpart to lib/composeEmailAction.ts -- same shape and same
// reasoning (look the customer's phone up fresh by jobberClientId rather
// than trusting a value passed from the client). Used by the Messages
// per-customer thread's reply box (ReplyForm.tsx) so staff can text back
// a customer, and by the Reactivation Pipeline's ComposeSmsForm so staff
// can text a reactivation opportunity without leaving that page.
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { userWhoCan } from "@/lib/access";
import { recordAuditLog } from "@/lib/auditLog";
import { sendManualSms } from "@/lib/notifications";

export async function sendManualSmsToCustomer(
  jobberClientId: string,
  formData: FormData
): Promise<{ error: string | null }> {
  const actor = await userWhoCan("messages_send");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const body = String(formData.get("body") ?? "").trim();

  if (!body) {
    return { error: "Write a message before sending." };
  }

  const { data: customer, error: customerError } = await supabaseServer
    .from("customers")
    .select("phone")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (customerError || !customer) {
    return { error: "Couldn't find this customer's record." };
  }

  if (!customer.phone) {
    return { error: "This customer has no phone number on file." };
  }

  const sent = await sendManualSms({
    toPhone: customer.phone,
    body,
    jobberClientId,
    createdByUserId: actor.id,
    createdByName: actor.name,
  });

  if (!sent) {
    return {
      error: "The text couldn't be sent. Check the Twilio configuration and try again.",
    };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "contact_history_sms",
    entityId: jobberClientId,
    entityLabel: body.slice(0, 80),
    after: { body },
  });

  revalidatePath(`/customers/${encodeURIComponent(jobberClientId)}`);
  revalidatePath(`/messages/${encodeURIComponent(jobberClientId)}`);
  revalidatePath("/messages");
  // Cheap no-op when sent from the Messages thread instead -- same
  // "revalidate every page this action might have been called from"
  // reasoning as sendManualEmailToCustomer.
  revalidatePath("/customers/intelligence");

  return { error: null };
}
