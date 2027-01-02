// A text or email someone on staff wrote to a customer, from Messages: sent
// now, or later by lib/scheduledMessages.ts. Goes to the customer's own number
// or address, whatever their automatic messages are set to.
import "server-only";
import { recordAuditLog, type AuditActor } from "@/lib/auditLog";
import { sendManualEmail, sendManualSms } from "@/lib/notifications";
import { supabaseServer } from "@/lib/supabase-server";

export type Channel = "sms" | "email";

// A reply keeps the subject of the last email they sent.
async function replySubject(clientId: string): Promise<string> {
  const { data } = await supabaseServer
    .from("contact_history")
    .select("subject")
    .eq("jobber_client_id", clientId)
    .eq("channel", "email")
    .eq("direction", "inbound")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const subject = (data?.subject as string | null)?.trim() || "your message to Valley Turf Revival";
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`;
}

export async function sendStaffMessage(message: {
  clientId: string;
  channel: Channel;
  body: string;
  by: { id: string | null; name: string | null };
  actor: AuditActor;
  relatedType?: string;
  relatedId?: string;
}): Promise<{ error: string | null }> {
  const { clientId, channel, by } = message;
  const body = message.body.trim();
  if (!body) return { error: "Write a message first." };

  const { data: customer, error } = await supabaseServer
    .from("customers")
    .select("full_name, email, phone")
    .eq("jobber_client_id", clientId)
    .maybeSingle();
  if (error || !customer) return { error: "Couldn't find this customer's record." };

  const shared = {
    body,
    jobberClientId: clientId,
    createdByUserId: by.id,
    createdByName: by.name,
    relatedType: message.relatedType,
    relatedId: message.relatedId,
  };
  if (channel === "sms") {
    if (!customer.phone) return { error: "This customer has no phone number on file." };
    if (!(await sendManualSms({ ...shared, toPhone: customer.phone as string })))
      return { error: "The text didn't go through. Try again in a minute." };
  } else {
    if (!customer.email) return { error: "This customer has no email address on file." };
    const sent = await sendManualEmail({
      ...shared,
      toEmail: customer.email as string,
      customerName: customer.full_name as string | null,
      subject: await replySubject(clientId),
    });
    if (!sent) return { error: "The email didn't go through. Try again in a minute." };
  }

  await recordAuditLog({
    actor: message.actor,
    action: "create",
    entityType: channel === "sms" ? "contact_history_sms" : "contact_history_email",
    entityId: clientId,
    entityLabel: body.slice(0, 80),
    after: { body },
  });
  return { error: null };
}
