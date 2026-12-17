// Tells the customer when their autopay payment fails, with a link to
// update their card (Ryan, 2026-12-17, after Darcy Wearing's declined
// card). Sent once per invoice -- a retry that fails again doesn't send a
// second message. Automatic, so it respects "opted out of messages";
// texts only go out 8am-8pm Phoenix time (email only otherwise). Never
// throws: a failed notice must not affect the charge flow.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getBaseUrl } from "@/lib/baseUrl";
import { getBusiness } from "@/lib/business";
import { getOrCreateEnrollmentToken, getPaymentMethodByClientId } from "@/lib/autopay";
import { sendManualEmail, sendManualSms } from "@/lib/notifications";
import { firstNameFor } from "@/lib/nativeMigrationLogic";
import { methodLabel } from "@/lib/paymentMethodLabel";
import { failedPaymentMessage, isTextingHour } from "@/lib/updateCardLinkLogic";

const NOTICE_ENTITY = "autopay_failure_notice";

function phoenixHourNow(): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date());
  return Number(hour);
}

export async function notifyCustomerOfFailedAutopay(params: {
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  jobberClientId: string;
  kind: "card" | "bank";
}): Promise<void> {
  try {
    const { data: already } = await supabaseServer
      .from("audit_log")
      .select("id")
      .eq("entity_type", NOTICE_ENTITY)
      .eq("entity_id", params.invoiceId)
      .limit(1);

    if (already && already.length > 0) return;

    const { data: customer } = await supabaseServer
      .from("customers")
      .select("full_name, first_name, company_name, email, phone, notifications_opted_out")
      .eq("jobber_client_id", params.jobberClientId)
      .maybeSingle();

    if (!customer || customer.notifications_opted_out === true) return;
    if (!customer.email && !customer.phone) return;

    const token = await getOrCreateEnrollmentToken(params.jobberClientId);
    if (!token.ok) {
      console.error("Failed-payment notice: no autopay link:", token.error);
      return;
    }

    const saved = await getPaymentMethodByClientId(params.jobberClientId);
    const biz = await getBusiness();
    const baseUrl = await getBaseUrl();
    const name = customer.full_name || customer.company_name || null;

    const message = failedPaymentMessage({
      firstName: firstNameFor(customer.first_name || name),
      kind: params.kind,
      methodLabel: saved?.stripePaymentMethodId
        ? methodLabel(saved.methodType, saved.cardBrand, saved.cardLast4)
        : null,
      invoiceNumber: params.invoiceNumber,
      amount: params.amount,
      link: `${baseUrl}/autopay/${token.token}`,
      businessName: biz.name,
      businessPhone: biz.phoneDisplay,
    });

    const sentTo: string[] = [];

    if (customer.email) {
      const ok = await sendManualEmail({
        toEmail: customer.email,
        customerName: name,
        subject: message.subject,
        body: message.text,
        jobberClientId: params.jobberClientId,
        createdByName: "Autopay",
      });
      if (ok) sentTo.push(customer.email);
    }

    if (customer.phone && isTextingHour(phoenixHourNow())) {
      const ok = await sendManualSms({
        toPhone: customer.phone,
        body: message.text,
        jobberClientId: params.jobberClientId,
        createdByName: "Autopay",
      });
      if (ok) sentTo.push(customer.phone);
    }

    if (sentTo.length === 0) return;

    await supabaseServer.from("audit_log").insert({
      actor_name: "System",
      action: "create",
      entity_type: NOTICE_ENTITY,
      entity_id: params.invoiceId,
      entity_label: `Failed-payment notice for invoice ${params.invoiceNumber}`,
      changes: { sent_to: { before: null, after: sentTo.join(", ") } },
    });
  } catch (error) {
    console.error("Failed-payment notice error:", error);
  }
}
