// Unified customer contact history (email, SMS, manually-logged phone
// calls) -- see migration 056_add_contact_history.sql's header comment
// for the full schema reasoning. This file has three jobs:
//
//   1. logContactHistory() -- called from inside every customer-facing
//      send function in lib/notifications.ts, right after a successful
//      send. Best-effort and non-throwing: a logging failure should
//      never take down the actual email/SMS send it's recording.
//   2. markEmailDelivered/markEmailOpened -- called by the Resend
//      webhook handler (app/api/webhooks/resend/route.ts) to update a
//      row after the fact, matched by resend_email_id.
//   3. getContactHistoryForCustomer() -- reads contact_history AND
//      portal_messages (migration 023) for one customer and merges them
//      into a single chronological timeline for the Customer page. Chat
//      messages live in their own table already shaped exactly right
//      (sender, body, created_at) -- no reason to copy them into
//      contact_history too, just merge at read time.
//
// logContactHistory also fires the home-screen push badge (lib/webPush.ts)
// for an inbound text/email reply -- Ryan + Brittanie, 2026-10-25: "would
// like our mobile app show on my home screen with a red dot like you see
// when there are other apps with new messages." See notifyInboundMessage
// below; app/portal/messages/actions.ts does the equivalent for a portal
// chat message, since those never pass through this function.
import "server-only";
import { emailText, loadCustomerEmails } from "@/lib/gmail";
import { loadEarlierMessages } from "@/lib/earlierMessages";
import { supabaseServer } from "@/lib/supabase-server";
import { sendPush } from "@/lib/webPush";

export type ContactChannel = "email" | "sms" | "call";
export type ContactDirection = "outbound" | "inbound";

export type LogContactHistoryParams = {
  jobberClientId: string | null;
  channel: ContactChannel;
  direction?: ContactDirection;
  subject?: string | null;
  summary?: string | null;
  relatedType?: string | null;
  relatedId?: string | null;
  // Only ever set for channel: "email" -- Resend's own message id,
  // captured from the send API's response body, so a later webhook
  // event can find this row again.
  resendEmailId?: string | null;
  // Only for channel: "sms" -- Twilio's message SID, so the delivery
  // status callback can find this row (lib/twilioDelivery.ts).
  twilioSid?: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  // For an inbound message that isn't asking for anything -- a tapback
  // ("Liked ...", see lib/tapbacks.ts). Files it as already read, so it
  // doesn't add to the unread badge, and sends no push notification.
  // It still shows in the conversation like any other entry.
  quiet?: boolean;
};

export async function logContactHistory(
  params: LogContactHistoryParams
): Promise<void> {
  // A row with no customer to attach to isn't useful on any Customer
  // page -- silently skip rather than insert an orphaned row. Every
  // real call site has a jobber_client_id in hand; this guards against
  // callers that don't (e.g. a lead with no linked customer yet).
  if (!params.jobberClientId) {
    return;
  }

  const { error } = await supabaseServer.from("contact_history").insert({
    jobber_client_id: params.jobberClientId,
    channel: params.channel,
    direction: params.direction ?? "outbound",
    subject: params.subject ?? null,
    summary: params.summary ?? null,
    related_type: params.relatedType ?? null,
    related_id: params.relatedId ?? null,
    resend_email_id: params.resendEmailId ?? null,
    twilio_sid: params.twilioSid ?? null,
    ...(params.twilioSid ? { delivery_status: "queued" } : {}),
    created_by_user_id: params.createdByUserId ?? null,
    created_by_name: params.createdByName ?? null,
    ...(params.quiet ? { read_at: new Date().toISOString() } : {}),
  });

  if (error) {
    // Logging is a nice-to-have next to the actual send -- a customer
    // who received their invoice email but doesn't get a contact-history
    // row is a much smaller problem than the send itself failing, so
    // this only logs to the console rather than throwing back into
    // whatever notification function called it.
    console.error("logContactHistory failed:", error.message, params);
    return;
  }

  // Buzz the home-screen badge for every inbound customer reply (SMS or
  // email) -- excludes channel "call" since those are logged by staff
  // after the fact (the Log Phone Call button), not something that just
  // arrived while a phone was in someone's pocket, so pushing one would
  // just be notifying someone about their own note. Awaited (Ryan,
  // 2026-11-13: only 1 of many inbound texts ever buzzed his phone) --
  // this used to be `void notifyInboundMessage(params)`, but every
  // caller is a serverless webhook that returns its response right
  // after this function does, and Vercel freezes the function as soon
  // as the response is sent, so an un-awaited push was usually cut off
  // mid-flight and only occasionally finished in time. Safe to await:
  // notifyInboundMessage catches everything itself and never throws, so
  // a push hiccup still can't take down the contact-history logging.
  if (params.direction === "inbound" && params.channel !== "call" && !params.quiet) {
    await notifyInboundMessage(params);
  }
}

async function notifyInboundMessage(
  params: LogContactHistoryParams
): Promise<void> {
  try {
    const [unreadCount, senderName] = await Promise.all([
      getUnreadMessageCount(),
      getCustomerDisplayName(params.jobberClientId),
    ]);
    const channelLabel = params.channel === "sms" ? "text" : "email";

    await sendPush("customer_message", {
      // Ryan (2026-11-14): the lock-screen preview only showed "New
      // customer mess..." -- no way to tell who it was from without
      // opening it. The title is the one line every platform shows in
      // full, so the sender's name goes there and the message itself
      // stays in the body. Falls back to the old generic title only if
      // the name lookup comes up empty.
      title: senderName ?? "New customer message",
      body:
        params.summary?.trim() || params.subject || `New ${channelLabel} reply`,
      url: params.jobberClientId
        ? `/messages/${encodeURIComponent(params.jobberClientId)}`
        : "/messages",
      badgeCount: unreadCount,
    });
  } catch (err) {
    console.error("notifyInboundMessage failed:", err);
  }
}

// Same name-resolution order as lib/composeEmailAction.ts. Never throws
// -- a failed lookup just means the push falls back to its generic
// title rather than not being sent at all.
export async function getCustomerDisplayName(
  jobberClientId: string | null
): Promise<string | null> {
  if (!jobberClientId) return null;

  const { data, error } = await supabaseServer
    .from("customers")
    .select("full_name, first_name, last_name, company_name")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (error || !data) return null;

  const name =
    (data.full_name as string | null) ||
    [data.first_name, data.last_name].filter(Boolean).join(" ") ||
    (data.company_name as string | null) ||
    "";

  return name.trim() || null;
}

export async function markEmailDelivered(resendEmailId: string): Promise<void> {
  const { error } = await supabaseServer
    .from("contact_history")
    .update({ delivered_at: new Date().toISOString() })
    .eq("resend_email_id", resendEmailId)
    // Never overwrite an existing delivered_at -- Resend can resend the
    // same webhook event, and the first timestamp is the accurate one.
    .is("delivered_at", null);

  if (error) {
    console.error("markEmailDelivered failed:", error.message, resendEmailId);
  }
}

export async function markEmailOpened(resendEmailId: string): Promise<void> {
  const { error } = await supabaseServer
    .from("contact_history")
    .update({ opened_at: new Date().toISOString() })
    .eq("resend_email_id", resendEmailId)
    .is("opened_at", null);

  if (error) {
    console.error("markEmailOpened failed:", error.message, resendEmailId);
  }
}

// Called when staff open a customer's message thread (app/(platform)/
// messages/[clientId]/page.tsx) -- same "load the page, mark it seen"
// convention that page already uses for portal_messages. Scoped to
// direction: "inbound" across both channel: "email" and channel: "sms"
// (inbound texts, added for the Twilio webhook, get a read_at the exact
// same way inbound email replies already did -- was email-only until then).
export async function markInboundMessagesRead(
  jobberClientId: string
): Promise<void> {
  const { error } = await supabaseServer
    .from("contact_history")
    .update({ read_at: new Date().toISOString() })
    .eq("jobber_client_id", jobberClientId)
    .in("channel", ["email", "sms"])
    .eq("direction", "inbound")
    .is("read_at", null);

  if (error) {
    console.error("markInboundMessagesRead failed:", error.message, jobberClientId);
  }
}

// Total unread count across all three message sources this app has --
// portal chat (portal_messages), inbound email replies, and inbound texts
// (both contact_history). Powers the Sidebar's "Messages" nav badge
// (app/components/layout/Sidebar.tsx via app/(platform)/layout.tsx), so
// staff can tell there's something new without opening the inbox page.
// head: true + count: "exact" asks Postgres for just the row count, not
// the rows themselves.
export async function getUnreadMessageCount(): Promise<number> {
  const [historyResult, chatResult] = await Promise.all([
    supabaseServer
      .from("contact_history")
      .select("id", { count: "exact", head: true })
      .in("channel", ["email", "sms"])
      .eq("direction", "inbound")
      .is("read_at", null),

    supabaseServer
      .from("portal_messages")
      .select("id", { count: "exact", head: true })
      .eq("sender", "customer")
      .is("read_at", null),
  ]);

  return (historyResult.count ?? 0) + (chatResult.count ?? 0);
}

export type ContactHistoryEntry = {
  id: string;
  channel: ContactChannel | "chat";
  direction: ContactDirection;
  subject: string | null;
  summary: string | null;
  openedAt: string | null;
  deliveredAt: string | null;
  // Text delivery result from Twilio (migration 109): queued, sent,
  // delivered, failed or undelivered. Null for email and older texts.
  deliveryStatus: string | null;
  deliveryErrorCode: string | null;
  createdByName: string | null;
  createdAt: string;
  // "voicemail" + the Twilio recording id for a saved voicemail.
  relatedType?: string | null;
  relatedId?: string | null;
};

type ContactHistoryRow = {
  id: string;
  channel: ContactChannel;
  direction: ContactDirection;
  subject: string | null;
  summary: string | null;
  opened_at: string | null;
  delivered_at: string | null;
  delivery_status: string | null;
  delivery_error_code: string | null;
  created_by_name: string | null;
  created_at: string;
  related_type?: string | null;
  related_id?: string | null;
};

type PortalMessageRow = {
  id: string;
  sender: "customer" | "staff";
  sender_name: string | null;
  body: string;
  created_at: string;
};

export async function getContactHistoryForCustomer(
  jobberClientId: string
): Promise<ContactHistoryEntry[]> {
  const [historyResult, messagesResult, earlierMessages, gmailMessages] = await Promise.all([
    supabaseServer
      .from("contact_history")
      .select(
        "id, channel, direction, subject, summary, opened_at, delivered_at, delivery_status, delivery_error_code, created_by_name, created_at, related_type, related_id"
      )
      .eq("jobber_client_id", jobberClientId)
      .order("created_at", { ascending: false })
      .limit(100),

    supabaseServer
      .from("portal_messages")
      .select("id, sender, sender_name, body, created_at")
      .eq("jobber_client_id", jobberClientId)
      .order("created_at", { ascending: false })
      .limit(100),

    loadEarlierMessages(jobberClientId),
    loadCustomerEmails(jobberClientId),
  ]);

  const historyRows = (historyResult.data ?? []) as ContactHistoryRow[];
  const messageRows = (messagesResult.data ?? []) as PortalMessageRow[];

  const historyEntries: ContactHistoryEntry[] = historyRows.map((row) => ({
    id: `history-${row.id}`,
    channel: row.channel,
    direction: row.direction,
    subject: row.subject,
    summary: row.summary,
    openedAt: row.opened_at,
    deliveredAt: row.delivered_at,
    deliveryStatus: row.delivery_status,
    deliveryErrorCode: row.delivery_error_code,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
    relatedType: row.related_type ?? null,
    relatedId: row.related_id ?? null,
  }));

  const chatEntries: ContactHistoryEntry[] = messageRows.map((row) => ({
    id: `chat-${row.id}`,
    channel: "chat",
    direction: row.sender === "customer" ? "inbound" : "outbound",
    subject: row.sender === "customer" ? "Chat from customer" : "Chat to customer",
    summary: row.body,
    openedAt: null,
    deliveredAt: null,
    deliveryStatus: null,
    deliveryErrorCode: null,
    createdByName: row.sender_name,
    createdAt: row.created_at,
  }));

  const earlierEntries: ContactHistoryEntry[] = earlierMessages.map((row) => ({
    id: `jobber-${row.id}`,
    channel: row.channel,
    direction: row.direction,
    subject: row.subject ?? row.type,
    summary: row.body,
    openedAt: null,
    deliveredAt: null,
    deliveryStatus: null,
    deliveryErrorCode: null,
    createdByName: row.sent_by,
    createdAt: row.sent_at,
    relatedType: "jobber",
    relatedId: row.id,
  }));

  const gmailEntries: ContactHistoryEntry[] = gmailMessages.map((row) => ({
    id: `gmail-${row.id}`,
    channel: "email",
    direction: row.direction,
    subject: row.subject,
    summary: emailText(row),
    openedAt: null,
    deliveredAt: null,
    deliveryStatus: null,
    deliveryErrorCode: null,
    createdByName: null,
    createdAt: row.sent_at,
    relatedType: "gmail",
    relatedId: null,
  }));

  return [...historyEntries, ...chatEntries, ...earlierEntries, ...gmailEntries].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
