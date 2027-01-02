"use server";

// Everything the Messages screen sends, books or looks up.
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { bookVisit, loadDay, type Booking } from "@/lib/bookFromText";
import { BOOKED_BY_TEXT } from "@/lib/bookingConfirmation";
import type { DayVisit } from "@/lib/bookingText";
import { getAccess, userWhoCan } from "@/lib/access";
import { loadNoTexts } from "@/lib/groupText";
import { fillName } from "@/lib/groupTextLogic";
import { isLeftOut } from "@/lib/moneyMessages";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { formatPhone } from "@/lib/phoneFormat";
import { changeMessage, saveMessages, sendDueMessages, sendMessageNow } from "@/lib/scheduledMessages";
import { escapeSearchValue, phonePatterns } from "@/lib/searchUtils";
import { selectByIds } from "@/lib/selectByIds";
import { shortDay } from "@/lib/shortDay";
import { sendStaffMessage, type Channel } from "@/lib/staffMessages";
import { supabaseServer } from "@/lib/supabase-server";
import { canText } from "@/lib/theirCustomers";

type Result = { error: string | null };
const SIGN_IN = { error: "You must be signed in." };

// The list, every conversation and the badge.
function refresh(clientId?: string) {
  revalidatePath("/messages", "layout");
  if (clientId) revalidatePath(`/customers/${encodeURIComponent(clientId)}`);
}

const soon = (sendAt: string): boolean => !(Date.parse(sendAt) > Date.now());

// Sends a message, now or at `sendAt`, and puts a visit on the schedule with it
// when there is one to book. The visit goes first: a text saying "see you
// Saturday" with nothing on Saturday is the worse mistake.
export async function sendMessage(input: {
  clientId: string;
  channel: Channel;
  body: string;
  sendAt: string | null;
  booking: Booking | null;
}): Promise<Result> {
  const { user, can } = await getAccess();
  if (!user) return SIGN_IN;
  const { clientId, channel, booking, sendAt } = input;
  if (!(await canText(clientId))) return { error: "Your login can't send messages to this customer." };
  if (booking && !(can("schedule_move") && can("jobs_edit"))) return { error: "Your login can't book visits." };
  const body = input.body.trim();
  if (!body) return { error: "Write a message first." };
  if (channel !== "sms" && channel !== "email") return { error: "Pick text or email." };
  if (sendAt && soon(sendAt)) return { error: "Pick a time that hasn't passed." };

  let visitId: string | null = null;
  if (booking) {
    const booked = await bookVisit(clientId, booking, user);
    if (booked.error !== null) return { error: `Nothing was sent. ${booked.error}` };
    visitId = booked.visitId;
  }

  const { error } = sendAt
    ? await saveMessages([{ clientId, channel, body, sendAt, visitId }], user)
    : await sendStaffMessage({
        clientId,
        channel,
        body,
        by: user,
        actor: user,
        ...(visitId ? { relatedType: BOOKED_BY_TEXT, relatedId: visitId } : {}),
      });
  refresh(clientId);
  return { error: error && visitId ? `The visit is booked, but the message didn't go: ${error}` : error };
}

// "Book This" on a text that already went out.
export async function bookFromSent(clientId: string, booking: Booking, messageId: string | null): Promise<Result> {
  const user = (await userWhoCan("jobs_edit")) && (await userWhoCan("schedule_move"));
  if (!user) return SIGN_IN;
  const booked = await bookVisit(clientId, booking, user);
  if (booked.error !== null) return { error: booked.error };
  if (messageId) {
    await supabaseServer
      .from("contact_history")
      .update({ related_type: BOOKED_BY_TEXT, related_id: booked.visitId })
      .eq("id", messageId)
      .eq("jobber_client_id", clientId)
      .is("related_id", null);
  }
  refresh(clientId);
  return { error: null };
}

export async function visitsOn(day: string): Promise<DayVisit[]> {
  return (await userWhoCan("schedule_move")) && /^\d{4}-\d{2}-\d{2}$/.test(day) ? loadDay(day) : [];
}

export async function sendNow(id: string): Promise<Result> {
  if (!(await userWhoCan("messages_send"))) return SIGN_IN;
  const result = await sendMessageNow(id);
  refresh();
  return result;
}

export async function cancelLater(id: string): Promise<Result> {
  if (!(await userWhoCan("messages_send"))) return SIGN_IN;
  const changed = await changeMessage(id, { status: "canceled" });
  refresh();
  return { error: changed ? null : "It was already sent or canceled." };
}

export async function changeLater(id: string, body: string, sendAt: string): Promise<Result> {
  if (!(await userWhoCan("messages_send"))) return SIGN_IN;
  if (!body.trim()) return { error: "Write a message first." };
  if (soon(sendAt)) return { error: "Pick a time that hasn't passed." };
  const changed = await changeMessage(id, { body: body.trim(), send_at: new Date(sendAt).toISOString(), status: "waiting" });
  refresh();
  return { error: changed ? null : "It was already sent or canceled." };
}

const MOST_PEOPLE = 250;

// One text each. Nobody opted out, and nobody twice on one phone number.
export async function textGroup(
  ids: string[],
  body: string,
  sendAt: string | null,
): Promise<{ error: string | null; sent: number; later: number; failed: number }> {
  const none = { sent: 0, later: 0, failed: 0 };
  const user = await userWhoCan("messages_group");
  if (!user) return { ...SIGN_IN, ...none };
  if (!body.trim()) return { error: "Write a message first.", ...none };
  if (sendAt && soon(sendAt)) return { error: "Pick a time that hasn't passed.", ...none };
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return { error: "Pick someone to text.", ...none };
  if (wanted.length > MOST_PEOPLE) return { error: `That's more than ${MOST_PEOPLE} people. Pick fewer.`, ...none };

  const [{ rows, error }, { never }] = await Promise.all([
    selectByIds<{ jobber_client_id: string; full_name: string | null; phone: string | null }>(
      "customers",
      "jobber_client_id, full_name, phone",
      "jobber_client_id",
      wanted,
    ),
    loadNoTexts(),
  ]);
  if (error) return { error, ...none };
  const numbers = new Set<string>();
  const people = rows.filter((row) => {
    const digits = (row.phone ?? "").replace(/\D/g, "").slice(-10);
    if (never.has(row.jobber_client_id) || digits.length < 10 || numbers.has(digits)) return false;
    return Boolean(numbers.add(digits));
  });
  if (people.length === 0) return { error: "None of them can get texts.", ...none };

  const groupId = randomUUID();
  const at = sendAt ?? new Date().toISOString();
  const saved = await saveMessages(
    people.map((row) => ({ clientId: row.jobber_client_id, channel: "sms", body: fillName(body, row.full_name), sendAt: at, groupId })),
    user,
  );
  if (saved.error) return { error: saved.error, ...none };

  // What's left after 40 seconds goes with the next 5-minute check.
  const result = sendAt ? { sent: 0, held: 0, failed: 0, left: people.length } : await sendDueMessages({ groupId, seconds: 40 });
  refresh();
  return { error: null, sent: result.sent, later: result.left, failed: result.failed + result.held };
}

export type Found = { id: string; name: string; text: string; when: string };

// People by name or number, and messages with these words in them.
export async function searchMessages(words: string): Promise<{ people: Found[]; messages: Found[] }> {
  const query = words.trim();
  const { can } = await getAccess();
  if (!can("messages") || query.length < 3) return { people: [], messages: [] };
  const like = `%${escapeSearchValue(query)}%`;
  const [people, recent, earlier] = await Promise.all([
    supabaseServer
      .from("customers")
      .select("jobber_client_id, full_name, phone")
      .or([`full_name.ilike.${like}`, ...phonePatterns(query).map((pattern) => `phone.ilike.${pattern}`)].join(","))
      .limit(8),
    supabaseServer
      .from("contact_history")
      .select("jobber_client_id, summary, created_at")
      .in("channel", ["sms", "email"])
      .ilike("summary", like)
      .order("created_at", { ascending: false })
      .limit(60),
    supabaseServer
      .from("jobber_messages")
      .select("jobber_client_id, body, sent_at")
      .ilike("body", like)
      .order("sent_at", { ascending: false })
      .limit(60),
  ]);

  const today = phoenixToday();
  const newest = new Map<string, { text: string; at: string }>();
  for (const row of [
    ...(recent.data ?? []).map((r) => ({ id: r.jobber_client_id as string | null, text: r.summary as string, at: r.created_at as string })),
    ...(earlier.data ?? []).map((r) => ({ id: r.jobber_client_id as string | null, text: r.body as string, at: r.sent_at as string })),
  ]) {
    if (row.id && !newest.has(row.id) && !isLeftOut(can, row.text)) newest.set(row.id, row);
  }
  const found = Array.from(newest).slice(0, 20);
  const { rows } = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    found.map(([id]) => id),
  );
  const names = new Map(rows.map((row) => [row.jobber_client_id, row.full_name]));
  return {
    people: (people.data ?? []).map((row) => ({
      id: row.jobber_client_id as string,
      name: (row.full_name as string | null) ?? "Unnamed customer",
      text: row.phone && can("show_contact") ? (formatPhone(row.phone as string) ?? "") : "",
      when: "",
    })),
    messages: found.map(([id, { text, at }]) => {
      // The part with the words in it, not the start of a long one.
      const start = Math.max(0, text.toLowerCase().indexOf(query.toLowerCase()) - 30);
      return {
        id,
        name: names.get(id) ?? "Unnamed customer",
        text: `${start ? "..." : ""}${text.slice(start, start + 110)}`,
        when: shortDay(phoenixDayOf(at), today),
      };
    }),
  };
}
