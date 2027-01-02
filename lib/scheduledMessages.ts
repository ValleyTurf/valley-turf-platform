// Messages waiting to go out: Send Later, and each person in a Text a Group
// (migration 183). Checked every 5 minutes (app/api/ops/send-scheduled-messages).
import "server-only";
import { getUnreadMessageCount } from "@/lib/contactHistory";
import { sendPush } from "@/lib/webPush";
import { selectByIds } from "@/lib/selectByIds";
import { holdReason, type SendStatus } from "@/lib/sendLaterLogic";
import { sendStaffMessage, type Channel } from "@/lib/staffMessages";
import { supabaseServer } from "@/lib/supabase-server";

export type ScheduledMessage = {
  id: string;
  jobber_client_id: string;
  channel: Channel;
  body: string;
  send_at: string;
  status: SendStatus;
  note: string | null;
  group_id: string | null;
  visit_id: string | null;
  created_by_user_id: string | null;
  created_by_name: string | null;
  created_at: string;
};

const COLUMNS = "id, jobber_client_id, channel, body, send_at, status, note, group_id, visit_id, created_by_user_id, created_by_name, created_at";
// Still needs something: its time to come, or a person to look at it.
const OPEN: SendStatus[] = ["waiting", "sending", "held", "failed"];

// Empty until migration 183 has been run.
export async function listOpenMessages(clientId?: string): Promise<ScheduledMessage[]> {
  const query = supabaseServer.from("scheduled_messages").select(COLUMNS).in("status", OPEN);
  const { data, error } = await (clientId ? query.eq("jobber_client_id", clientId) : query).order("send_at", { ascending: true }).limit(500);
  return error ? [] : (data as ScheduledMessage[]);
}

export type NewMessage = { clientId: string; channel: Channel; body: string; sendAt: string; groupId?: string; visitId?: string | null };

export async function saveMessages(messages: NewMessage[], by: { id: string; name: string }): Promise<{ error: string | null }> {
  const { error } = await supabaseServer.from("scheduled_messages").insert(
    messages.map((message) => ({
      jobber_client_id: message.clientId,
      channel: message.channel,
      body: message.body.trim(),
      send_at: message.sendAt,
      status: "waiting",
      note: null,
      group_id: message.groupId ?? null,
      visit_id: message.visitId ?? null,
      created_by_user_id: by.id,
      created_by_name: by.name,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })),
  );
  if (!error) return { error: null };
  return { error: /scheduled_messages/.test(error.message) ? "Run migration 183 in Supabase first." : error.message };
}

const change = (values: Record<string, unknown>) =>
  supabaseServer.from("scheduled_messages").update({ ...values, updated_at: new Date().toISOString() });

// Only one that hasn't gone out. True if it was still there to change.
export async function changeMessage(id: string, values: { body?: string; send_at?: string; status: "waiting" | "canceled" }): Promise<boolean> {
  // A changed message is a fresh one: what they wrote before this was seen.
  const fresh = values.status === "waiting" ? { created_at: new Date().toISOString(), note: null } : {};
  const { data } = await change({ ...values, ...fresh })
    .eq("id", id)
    .in("status", ["waiting", "held", "failed"])
    .select("id");
  return (data ?? []).length > 0;
}

// Marked before it's sent, so two runs can't both send it.
async function send(message: ScheduledMessage): Promise<string | null> {
  const { data: claimed } = await change({ status: "sending" }).eq("id", message.id).eq("status", message.status).select("id");
  if (!claimed?.length) return "It was already sent or changed.";

  const { error } = await sendStaffMessage({
    clientId: message.jobber_client_id,
    channel: message.channel,
    body: message.body,
    by: { id: message.created_by_user_id, name: message.created_by_name },
    actor: null,
    ...(message.visit_id ? { relatedType: "booking_text", relatedId: message.visit_id } : {}),
  }).catch((problem) => ({ error: problem instanceof Error ? problem.message : "It didn't go through." }));
  await change(error ? { status: "failed", note: error } : { status: "sent", sent_at: new Date().toISOString(), note: null }).eq("id", message.id);
  return error;
}

// Sent because someone pressed Send Now, held or not.
export async function sendMessageNow(id: string): Promise<{ error: string | null }> {
  const { data } = await supabaseServer
    .from("scheduled_messages")
    .select(COLUMNS)
    .eq("id", id)
    .in("status", ["waiting", "held", "failed"])
    .maybeSingle();
  return { error: data ? await send(data as ScheduledMessage) : "It was already sent or canceled." };
}

// The newest text, email or portal message from each of these customers.
async function lastHeard(clientIds: string[], since: string): Promise<Map<string, string>> {
  const heard = new Map<string, string>();
  const note = (rows: { jobber_client_id: string; at: string }[]) => {
    for (const row of rows) {
      const at = new Date(row.at).toISOString();
      if (at > (heard.get(row.jobber_client_id) ?? "")) heard.set(row.jobber_client_id, at);
    }
  };
  const [history, chats, emails] = await Promise.all([
    selectByIds<{ jobber_client_id: string; created_at: string }>(
      "contact_history",
      "jobber_client_id, created_at",
      "jobber_client_id",
      clientIds,
      (query) => query.eq("direction", "inbound").in("channel", ["sms", "email"]).or("subject.is.null,subject.neq.Reaction").gte("created_at", since),
    ),
    selectByIds<{ jobber_client_id: string; created_at: string }>(
      "portal_messages",
      "jobber_client_id, created_at",
      "jobber_client_id",
      clientIds,
      (query) => query.eq("sender", "customer").gte("created_at", since),
    ),
    selectByIds<{ jobber_client_id: string; sent_at: string }>(
      "customer_emails",
      "jobber_client_id, sent_at",
      "jobber_client_id",
      clientIds,
      (query) => query.eq("direction", "inbound").gte("sent_at", since),
    ),
  ]);
  // Not knowing whether they wrote back is a reason to wait.
  if (history.error) throw new Error(history.error);
  note(history.rows.map((row) => ({ ...row, at: row.created_at })));
  note(chats.rows.map((row) => ({ ...row, at: row.created_at })));
  note(emails.rows.map((row) => ({ ...row, at: row.sent_at })));
  return heard;
}

export type SendResult = { sent: number; held: number; failed: number; left: number };

// Sends everything whose time has come. `groupId` sends just that group, right
// after it's written. Stops with time to spare; the next run picks up the rest.
export async function sendDueMessages(options: { groupId?: string; seconds: number }): Promise<SendResult> {
  const started = Date.now();
  const now = new Date(started);
  const result: SendResult = { sent: 0, held: 0, failed: 0, left: 0 };

  // A run that died partway: nobody knows if it went out, so it isn't resent.
  await change({ status: "failed", note: "It may not have gone out. Check before sending it again." })
    .eq("status", "sending")
    .lt("updated_at", new Date(started - 15 * 60_000).toISOString());

  let query = supabaseServer.from("scheduled_messages").select(COLUMNS).eq("status", "waiting").lte("send_at", now.toISOString());
  if (options.groupId) query = query.eq("group_id", options.groupId);
  const { data, error } = await query.order("send_at", { ascending: true }).limit(400);
  // Migration 183 hasn't been run: there's nothing to send.
  if (error && /scheduled_messages/.test(error.message)) return result;
  if (error) throw new Error(error.message);
  const due = data as ScheduledMessage[];
  if (due.length === 0) return result;

  const oldest = due.reduce((first, message) => (message.created_at < first ? message.created_at : first), due[0].created_at);
  const clientIds = due.map((message) => message.jobber_client_id);
  const [heard, optedOut] = await Promise.all([
    lastHeard(clientIds, oldest),
    selectByIds<{ jobber_client_id: string }>("customers", "jobber_client_id", "jobber_client_id", clientIds, (q) =>
      q.eq("notifications_opted_out", true),
    ),
  ]);
  const off = new Set(optedOut.rows.map((row) => row.jobber_client_id));

  for (const [i, message] of due.entries()) {
    if (Date.now() - started > options.seconds * 1000) {
      result.left = due.length - i;
      break;
    }
    const hold =
      holdReason(
        { sendAt: message.send_at, createdAt: new Date(message.created_at).toISOString(), lastHeardAt: heard.get(message.jobber_client_id) ?? null },
        now,
      ) ?? (message.group_id && off.has(message.jobber_client_id) ? "They opted out of messages" : null);
    if (hold) {
      await change({ status: "held", note: hold }).eq("id", message.id).eq("status", "waiting");
      result.held += 1;
    } else if (await send(message)) result.failed += 1;
    else result.sent += 1;
  }
  // Someone counted on it going out.
  if (result.held + result.failed > 0 && !options.groupId) {
    await sendPush("customer_message", {
      title: `${result.held + result.failed} message${result.held + result.failed === 1 ? "" : "s"} didn't go out`,
      body: "On hold in Messages, under Going Out Later.",
      url: "/messages?view=later",
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    }).catch(() => undefined);
  }
  return result;
}
