// "Needs reply": a conversation where the customer wrote last and nobody
// on staff has answered. The decision itself is a pure function so it can
// be checked without a database; loadNeedsReply() gathers the events.
//
// What counts:
//   * customer wrote  -- a portal chat message, or an inbound text/email
//     (a tapback like "Liked ..." is a reaction, not a question)
//     An email sent straight to Gmail counts too (lib/gmail.ts), from the day
//     they started coming in every 10 minutes; older ones were handled there.
//   * staff answered  -- a portal reply, a text/email staff typed (anything
//     with a staff member on it), or a logged phone call
//   * a reply written for later (lib/scheduledMessages.ts)
//   * "no reply needed" -- the button on the thread, for a "thanks!"
// Automated sends (invoice, reminder, receipt) do NOT count as answering.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { loadRecentGmail } from "@/lib/recentGmail";
import { isAutomaticReply } from "@/lib/gmailLogic";
import { listOpenMessages } from "@/lib/scheduledMessages";
import {
  findWaitingThreads,
  type ThreadEvent,
  type WaitingThread,
} from "@/lib/needsReplyLogic";

// Only recent conversations: a text from months ago that never got an
// answer is history, not a to-do.
const LOOKBACK_DAYS = 30;
const GMAIL_COUNTS_FROM = "2027-01-02T07:00:00Z";

export async function loadNeedsReply(): Promise<WaitingThread[]> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString();

  const [chatResult, inboundResult, staffResult, handledResult, gmail, later] =
    await Promise.all([
      fetchAllRows((from, to) =>
        supabaseServer
          .from("portal_messages")
          .select("jobber_client_id, sender, created_at")
          .gte("created_at", since)
          .order("id")
          .range(from, to)
      ),

      fetchAllRows((from, to) =>
        supabaseServer
          .from("contact_history")
          .select("jobber_client_id, created_at")
          .eq("direction", "inbound")
          .in("channel", ["email", "sms"])
          .or("subject.is.null,subject.neq.Reaction")
          .gte("created_at", since)
          .order("id")
          .range(from, to)
      ),

      fetchAllRows((from, to) =>
        supabaseServer
          .from("contact_history")
          .select("jobber_client_id, created_at")
          .eq("direction", "outbound")
          .or("created_by_user_id.not.is.null,channel.eq.call")
          .gte("created_at", since)
          .order("id")
          .range(from, to)
      ),

      supabaseServer
        .from("message_threads_handled")
        .select("jobber_client_id, handled_at")
        .gte("handled_at", since),

      loadRecentGmail(),
      listOpenMessages(),
    ]);

  for (const result of [chatResult, inboundResult, staffResult, handledResult]) {
    if (result.error) {
      console.error("loadNeedsReply query failed:", result.error.message);
      return [];
    }
  }

  const events: ThreadEvent[] = [];

  for (const row of (chatResult.data ?? []) as {
    jobber_client_id: string;
    sender: "customer" | "staff";
    created_at: string;
  }[]) {
    events.push({
      clientId: row.jobber_client_id,
      kind: row.sender === "customer" ? "customer" : "staff",
      at: row.created_at,
    });
  }

  for (const row of (inboundResult.data ?? []) as {
    jobber_client_id: string | null;
    created_at: string;
  }[]) {
    if (row.jobber_client_id) {
      events.push({ clientId: row.jobber_client_id, kind: "customer", at: row.created_at });
    }
  }

  for (const row of (staffResult.data ?? []) as {
    jobber_client_id: string | null;
    created_at: string;
  }[]) {
    if (row.jobber_client_id) {
      events.push({ clientId: row.jobber_client_id, kind: "staff", at: row.created_at });
    }
  }

  for (const row of (handledResult.data ?? []) as {
    jobber_client_id: string;
    handled_at: string;
  }[]) {
    events.push({ clientId: row.jobber_client_id, kind: "handled", at: row.handled_at });
  }

  // Already answered, it just goes out later. Held or canceled, they're still
  // waiting.
  for (const message of later) {
    if (message.status === "waiting" || message.status === "sending") {
      events.push({ clientId: message.jobber_client_id, kind: "handled", at: message.created_at });
    }
  }

  for (const email of gmail) {
    if (email.direction === "outbound") events.push({ clientId: email.clientId, kind: "staff", at: email.sentAt });
    else if (email.sentAt >= GMAIL_COUNTS_FROM && !isAutomaticReply(email.subject)) events.push({ clientId: email.clientId, kind: "customer", at: email.sentAt });
  }

  return findWaitingThreads(events);
}
