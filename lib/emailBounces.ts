// Email bounce alerts (migration 144; Ryan, 2026-12-20). Called from the
// Resend webhook when an email bounces or is marked as spam: flags the
// customer whose main email it was, and pushes an alert so the address
// gets fixed. A bounce to an extra contact's address (not the customer's
// main email) is only alerted, not flagged on the customer.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { sendPush } from "@/lib/webPush";
import { getUnreadMessageCount } from "@/lib/contactHistory";

export async function recordEmailBounce(params: {
  resendEmailId: string;
  to: string[];
  kind: "bounced" | "complained";
  detail: string | null;
}): Promise<void> {
  try {
    const addresses = params.to.map((a) => a.trim().toLowerCase()).filter(Boolean);

    // Which customer was this email for? contact_history knows by id.
    const { data: history } = await supabaseServer
      .from("contact_history")
      .select("jobber_client_id")
      .eq("resend_email_id", params.resendEmailId)
      .maybeSingle();

    let clientId = (history?.jobber_client_id as string | null) ?? null;

    if (!clientId && addresses.length > 0) {
      const { data: match } = await supabaseServer
        .from("customers")
        .select("jobber_client_id")
        .in("email", addresses)
        .limit(1)
        .maybeSingle();
      clientId = (match?.jobber_client_id as string | null) ?? null;
    }

    if (!clientId) return;

    const { data: customer } = await supabaseServer
      .from("customers")
      .select("full_name, email, email_bounced_at")
      .eq("jobber_client_id", clientId)
      .maybeSingle();

    if (!customer) return;

    const reason =
      params.kind === "complained"
        ? "Marked as spam"
        : params.detail?.trim().slice(0, 200) || "The email bounced";
    const mainEmail = (customer.email as string | null)?.trim().toLowerCase() ?? null;
    const isMainEmail = Boolean(mainEmail && addresses.includes(mainEmail));

    if (isMainEmail && !customer.email_bounced_at) {
      await supabaseServer
        .from("customers")
        .update({ email_bounced_at: new Date().toISOString(), email_bounce_reason: reason })
        .eq("jobber_client_id", clientId);
    }

    // One push per new flag (or per bounce to an extra contact).
    if (isMainEmail && customer.email_bounced_at) return;

    await sendPush("email_bounced", {
      title: `Email ${params.kind === "complained" ? "marked as spam" : "bounced"}: ${customer.full_name ?? "Customer"}`,
      body: `${addresses.join(", ")} - ${reason}`.slice(0, 180),
      url: `/customers/${encodeURIComponent(clientId)}?tab=property`,
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    });
  } catch (error) {
    console.error("recordEmailBounce failed:", error);
  }
}
