// The list on Messages: everyone with a text, email, portal message or open
// request, newest first, plus what went out today and what's waiting to go.
import "server-only";
import { formatWaiting } from "@/lib/needsReplyLogic";
import { loadNeedsReply } from "@/lib/needsReply";
import { phoenixToday, toPhoenixDateString } from "@/lib/phoenixDate";
import { loadRecentGmail } from "@/lib/recentGmail";
import { listOpenMessages } from "@/lib/scheduledMessages";
import { selectByIds } from "@/lib/selectByIds";
import { whenLabel } from "@/lib/sendLaterLogic";
import { supabaseServer } from "@/lib/supabase-server";

type PortalMessageRow = {
  jobber_client_id: string;
  sender: "customer" | "staff";
  body: string;
  read_at: string | null;
  created_at: string;
};

type PortalServiceRequestRow = {
  jobber_client_id: string;
  status: string;
  created_at: string;
};

// Customers' replies to a text or email this app sent.
type InboundMessageRow = {
  jobber_client_id: string | null;
  channel: "email" | "sms" | "call";
  subject: string | null;
  summary: string | null;
  read_at: string | null;
  created_at: string;
};

// Every text and email this app has sent.
type OutboundMessageRow = {
  jobber_client_id: string | null;
  channel: "email" | "sms" | "call";
  subject: string | null;
  summary: string | null;
  created_at: string;
};

type Draft = {
  jobberClientId: string;
  lastActivityAt: string;
  lastMessagePreview: string | null;
  lastMessageChannel: "sms" | "email" | "chat" | null;
  unreadCount: number;
  openRequestCount: number;
  waitingSince: string | null;
};

export type Channel = "sms" | "email" | "chat";
export type Conversation = {
  id: string;
  name: string;
  preview: string;
  channel: Channel | null;
  when: string;
  unread: number;
  requests: number;
  // "20m"; null when nobody is waiting on us.
  waiting: string | null;
  waitingSince: string | null;
};
export type SentLine = { key: string; id: string | null; name: string; channel: Channel; text: string; when: string };
export type LaterLine = { key: string; id: string; name: string; channel: Channel; text: string; when: string; problem: string | null };
export type Inbox = { conversations: Conversation[]; sentToday: SentLine[]; later: LaterLine[] };

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" });
const short = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 110);

export async function loadInbox(): Promise<Inbox> {
  const [waitingThreads, gmail, open, messagesResult, requestsResult, inboundMessagesResult, outboundResult] = await Promise.all([
    loadNeedsReply(),
    loadRecentGmail(),
    listOpenMessages(),

    supabaseServer
      .from("portal_messages")
      .select("jobber_client_id, sender, body, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),

    supabaseServer
      .from("portal_service_requests")
      .select("jobber_client_id, status, created_at")
      .neq("status", "resolved")
      .order("created_at", { ascending: false })
      .limit(500),

    // Customer replies to any email OR text this app sends (see
    // lib/replyRouting.ts + app/api/webhooks/resend/route.ts for email,
    // app/api/webhooks/twilio/route.ts for SMS) -- these used to only
    // ever show up buried on the individual Customer page's Contact
    // History. Merged into this same inbox below so a new reply is just
    // as visible as a new portal chat message.
    supabaseServer
      .from("contact_history")
      .select("jobber_client_id, channel, subject, summary, read_at, created_at")
      .in("channel", ["email", "sms"])
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(500),

    // Every outbound text/email this app has sent, most recent first.
    // Used both for the "Sent today" panel below and to fold into each
    // customer's lastActivityAt so the inbox reflects contact in either
    // direction, not just what the customer initiated.
    supabaseServer
      .from("contact_history")
      .select("jobber_client_id, channel, subject, summary, created_at")
      .eq("direction", "outbound")
      .in("channel", ["email", "sms"])
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const messages = (messagesResult.data ?? []) as PortalMessageRow[];
  const openRequests = (requestsResult.data ?? []) as PortalServiceRequestRow[];
  const inboundMessages = (inboundMessagesResult.data ?? []) as InboundMessageRow[];
  const outboundMessages = (outboundResult.data ?? []) as OutboundMessageRow[];

  const inboxMap = new Map<string, Draft>();

  function getOrCreate(jobberClientId: string): Draft {
    const existing = inboxMap.get(jobberClientId);

    if (existing) return existing;

    const created: Draft = {
      jobberClientId,
      lastActivityAt: "1970-01-01T00:00:00Z",
      lastMessagePreview: null,
      lastMessageChannel: null,
      unreadCount: 0,
      openRequestCount: 0,
      waitingSince: null,
    };

    inboxMap.set(jobberClientId, created);

    return created;
  }

  // Messages are already ordered newest-first, so the first time we see
  // a given customer here is genuinely their most recent message.
  for (const message of messages) {
    const row = getOrCreate(message.jobber_client_id);

    if (!row.lastMessagePreview) {
      row.lastMessagePreview = message.body;
      row.lastMessageChannel = "chat";
    }

    if (message.created_at > row.lastActivityAt) {
      row.lastActivityAt = message.created_at;
    }

    if (message.sender === "customer" && !message.read_at) {
      row.unreadCount += 1;
    }
  }

  for (const request of openRequests) {
    const row = getOrCreate(request.jobber_client_id);

    row.openRequestCount += 1;

    if (request.created_at > row.lastActivityAt) {
      row.lastActivityAt = request.created_at;
    }
  }

  // Inbound messages are already ordered newest-first too, so same
  // "first time seen wins the preview" logic as the portal messages loop
  // above.
  for (const inbound of inboundMessages) {
    if (!inbound.jobber_client_id) continue;

    const row = getOrCreate(inbound.jobber_client_id);
    const channel = inbound.channel === "sms" ? "sms" : "email";
    const preview = inbound.summary?.trim() || inbound.subject || (inbound.channel === "sms" ? "New text reply" : "New email reply");

    if (inbound.created_at > row.lastActivityAt) {
      row.lastActivityAt = inbound.created_at;

      // Newest activity overall for this customer -- let this reply take
      // over the preview line even if a portal message was seen first, so
      // the preview always reflects whatever actually came in last.
      row.lastMessagePreview = preview;
      row.lastMessageChannel = channel;
    } else if (!row.lastMessagePreview) {
      row.lastMessagePreview = preview;
      row.lastMessageChannel = channel;
    }

    if (!inbound.read_at) {
      row.unreadCount += 1;
    }
  }

  // Outbound sends never count toward unreadCount (nothing for staff to
  // "read" -- staff sent it), but they do count toward lastActivityAt and
  // can supply the preview line, same "newest wins" logic as above. This
  // is what makes lastActivityAt genuinely "most recent contact, either
  // direction" instead of only reflecting what the customer sent in.
  for (const outbound of outboundMessages) {
    if (!outbound.jobber_client_id) continue;

    const row = getOrCreate(outbound.jobber_client_id);
    const channel = outbound.channel === "sms" ? "sms" : "email";
    const preview = outbound.subject || outbound.summary || "Sent";

    if (outbound.created_at > row.lastActivityAt) {
      row.lastActivityAt = outbound.created_at;
      row.lastMessagePreview = preview;
      row.lastMessageChannel = channel;
    } else if (!row.lastMessagePreview) {
      row.lastMessagePreview = preview;
      row.lastMessageChannel = channel;
    }
  }

  // Straight to or from Gmail, the last 30 days. Never counted as unread: it
  // has been sitting in Gmail the whole time.
  for (const email of gmail) {
    const row = getOrCreate(email.clientId);
    if (email.sentAt <= new Date(row.lastActivityAt).toISOString()) continue;
    row.lastActivityAt = email.sentAt;
    row.lastMessagePreview = (email.direction === "inbound" && email.body?.trim()) || email.subject || "Email";
    row.lastMessageChannel = "email";
  }

  for (const thread of waitingThreads) {
    getOrCreate(thread.clientId).waitingSince = thread.since;
  }

  const now = new Date();
  const today = phoenixToday(now);
  const sent = outboundMessages.filter((row) => toPhoenixDateString(row.created_at) === today);
  const { rows } = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    [...inboxMap.keys(), ...sent.flatMap((row) => row.jobber_client_id ?? []), ...open.map((row) => row.jobber_client_id)],
  );
  const names = new Map(rows.map((row) => [row.jobber_client_id, row.full_name]));
  const nameOf = (id: string | null) => (id && names.get(id)) || "Unnamed customer";
  const when = (iso: string) => (toPhoenixDateString(iso) === today ? TIME : DAY).format(new Date(iso));

  return {
    conversations: Array.from(inboxMap.values())
      .sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1))
      .map((row) => ({
        id: row.jobberClientId,
        name: nameOf(row.jobberClientId),
        preview: short(row.lastMessagePreview),
        channel: row.lastMessageChannel,
        when: when(row.lastActivityAt),
        unread: row.unreadCount,
        requests: row.openRequestCount,
        waiting: row.waitingSince ? formatWaiting(row.waitingSince, now) : null,
        waitingSince: row.waitingSince,
      })),
    sentToday: sent.map((row, i) => ({
      key: `${row.created_at}-${i}`,
      id: row.jobber_client_id,
      name: nameOf(row.jobber_client_id),
      channel: row.channel === "sms" ? "sms" : "email",
      text: short(row.subject || row.summary || "Sent"),
      when: when(row.created_at),
    })),
    later: open.map((row) => ({
      key: row.id,
      id: row.jobber_client_id,
      name: nameOf(row.jobber_client_id),
      channel: row.channel,
      text: short(row.body),
      when: whenLabel(row.send_at, now),
      problem: row.status === "held" || row.status === "failed" ? row.note : null,
    })),
  };
}
