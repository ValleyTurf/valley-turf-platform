// Sends a customer the link to update the card or bank account their
// autopay uses (customer page > Invoices > Autopay). The same
// /autopay/{token} page customers already use: it shows what's on file,
// has a "Change Card or Bank Account" button, and pays any open invoice
// once the new one is saved. A deliberate staff send, so it goes out
// even if the customer is opted out of automated messages.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getBaseUrl } from "@/lib/baseUrl";
import { getBusiness } from "@/lib/business";
import { getOrCreateEnrollmentToken, getPaymentMethodByClientId } from "@/lib/autopay";
import { sendManualEmail, sendManualSms } from "@/lib/notifications";
import { firstNameFor } from "@/lib/nativeMigrationLogic";
import { methodLabel } from "@/lib/paymentMethodLabel";
import { updateCardMessage } from "@/lib/updateCardLinkLogic";

export type UpdateCardChannel = "email" | "text" | "both";

export async function sendUpdateCardLink(params: {
  jobberClientId: string;
  channel: UpdateCardChannel;
  actorName: string;
}): Promise<{ ok: true; sentTo: string[] } | { ok: false; error: string }> {
  const { data: customer } = await supabaseServer
    .from("customers")
    .select("full_name, first_name, company_name, email, phone")
    .eq("jobber_client_id", params.jobberClientId)
    .maybeSingle();

  if (!customer) return { ok: false, error: "Couldn't find this customer's record." };

  const wantEmail = params.channel !== "text";
  const wantText = params.channel !== "email";

  if (wantEmail && !wantText && !customer.email) return { ok: false, error: "This customer has no email on file." };
  if (wantText && !wantEmail && !customer.phone) return { ok: false, error: "This customer has no phone number on file." };
  if (!customer.email && !customer.phone) return { ok: false, error: "This customer has no email or phone on file." };

  const token = await getOrCreateEnrollmentToken(params.jobberClientId);
  if (!token.ok) return { ok: false, error: token.error };

  const saved = await getPaymentMethodByClientId(params.jobberClientId);
  const biz = await getBusiness();
  const baseUrl = await getBaseUrl();
  const name = customer.full_name || customer.company_name || null;

  const message = updateCardMessage({
    firstName: firstNameFor(customer.first_name || name),
    methodLabel: saved?.stripePaymentMethodId
      ? methodLabel(saved.methodType, saved.cardBrand, saved.cardLast4)
      : null,
    link: `${baseUrl}/autopay/${token.token}`,
    businessName: biz.name,
    businessPhone: biz.phoneDisplay,
  });

  const sentTo: string[] = [];
  const failed: string[] = [];

  if (wantEmail && customer.email) {
    const ok = await sendManualEmail({
      toEmail: customer.email,
      customerName: name,
      subject: message.subject,
      body: message.text,
      jobberClientId: params.jobberClientId,
      createdByName: params.actorName,
    });
    (ok ? sentTo : failed).push(customer.email);
  }

  if (wantText && customer.phone) {
    const ok = await sendManualSms({
      toPhone: customer.phone,
      body: message.text,
      jobberClientId: params.jobberClientId,
      createdByName: params.actorName,
    });
    (ok ? sentTo : failed).push(customer.phone);
  }

  if (sentTo.length === 0) {
    return { ok: false, error: `Couldn't send to ${failed.join(" or ")}. Check the email/text settings and try again.` };
  }

  return { ok: true, sentTo };
}
