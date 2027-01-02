// "Send Booking Confirmation" on a visit. Only ever sent by the button:
// Ryan often moves a visit around before it's settled (2026-12-31).
import "server-only";
import { getBusiness } from "@/lib/business";
import { getNotificationRecipients } from "@/lib/customerContacts";
import {
  bookingDateLabel,
  bookingMessage,
  CONFIRM_WHEN_MORE_THAN_DAYS,
  daysUntil,
  type Message,
} from "@/lib/customerConfirmationsLogic";
import { loadNotificationPrefs, prefsFor } from "@/lib/notificationPrefs";
import { recipientsForChannel } from "@/lib/notificationPrefsLogic";
import { sendManualEmail, sendManualSms } from "@/lib/notifications";
import { findBooking } from "@/lib/bookingText";
import { phoenixDayOf, phoenixToday, toPhoenixDateString } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";

const RELATED = "booking_confirmation";
// A text someone wrote themselves and booked the visit from (lib/bookFromText.ts).
export const BOOKED_BY_TEXT = "booking_text";

type Told = { related_type: string | null; summary: string | null; created_at: string };

// Whether that message told them the date the visit is on now.
function toldThisDate(row: Told | undefined, startAt: string): boolean {
  if (!row?.summary) return false;
  if (row.related_type !== BOOKED_BY_TEXT) return row.summary.includes(`${bookingDateLabel(startAt)}.`);
  const booking = findBooking(row.summary, phoenixDayOf(row.created_at));
  return booking !== null && Date.parse(`${booking.day}T${booking.time}:00-07:00`) === Date.parse(startAt);
}

type Booking = {
  clientId: string;
  customerName: string | null;
  phones: string[];
  emails: string[];
  message: Message;
  // When this date's confirmation went out.
  sentAt: string | null;
  // One went out for an earlier date.
  moved: boolean;
  canSend: boolean;
};

export async function loadBooking(visitId: string): Promise<Booking | null> {
  const { data: visit } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_client_id, customer_name, start_at, visit_status, completed_at")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();
  const day = toPhoenixDateString(visit?.start_at);
  if (!visit?.jobber_client_id || !day || visit.completed_at || (visit.visit_status ?? "").toUpperCase() === "COMPLETED") return null;

  const clientId = visit.jobber_client_id as string;
  const [{ data: customer }, { data: sent }, business, prefs] = await Promise.all([
    supabaseServer.from("customers").select("phone, email, notifications_opted_out").eq("jobber_client_id", clientId).maybeSingle(),
    supabaseServer
      .from("contact_history")
      .select("related_type, summary, created_at")
      .in("related_type", [RELATED, BOOKED_BY_TEXT])
      .eq("related_id", visitId)
      .order("created_at", { ascending: false })
      .limit(1),
    getBusiness(),
    loadNotificationPrefs([clientId]),
  ]);
  const recipients = recipientsForChannel(
    prefsFor(prefs, clientId).reminderChannel,
    await getNotificationRecipients(clientId, customer?.email?.trim() || null, customer?.phone?.trim() || null)
  );

  const dateLabel = bookingDateLabel(visit.start_at as string);
  const last = sent?.[0] as Told | undefined;
  const sentForThisDate = toldThisDate(last, visit.start_at as string);
  const moved = Boolean(last) && !sentForThisDate;
  return {
    clientId,
    customerName: visit.customer_name,
    ...recipients,
    message: bookingMessage({ name: visit.customer_name, business, dateLabel, moved }),
    sentAt: sentForThisDate ? last!.created_at : null,
    moved,
    canSend:
      !sentForThisDate &&
      !customer?.notifications_opted_out &&
      recipients.phones.length + recipients.emails.length > 0 &&
      daysUntil(day, phoenixToday()) > CONFIRM_WHEN_MORE_THAN_DAYS,
  };
}

// Which of these visits had their current date confirmed to the customer.
export async function bookedVisitIds(
  visits: { jobber_visit_id: string; start_at: string | null }[]
): Promise<Set<string>> {
  if (visits.length === 0) return new Set();
  const { data } = await supabaseServer
    .from("contact_history")
    .select("related_id, related_type, summary, created_at")
    .in("related_type", [RELATED, BOOKED_BY_TEXT])
    .in("related_id", visits.map((visit) => visit.jobber_visit_id))
    .order("created_at", { ascending: true });
  const last = new Map((data ?? []).map((row) => [row.related_id as string, row as Told]));
  return new Set(
    visits
      .filter((visit) => visit.start_at && toldThisDate(last.get(visit.jobber_visit_id), visit.start_at))
      .map((visit) => visit.jobber_visit_id)
  );
}

export async function sendBooking(visitId: string, sentBy: string): Promise<{ error: string | null }> {
  const booking = await loadBooking(visitId);
  if (!booking?.canSend) return { error: "This visit can't be confirmed right now. Refresh and check the date." };

  const shared = { jobberClientId: booking.clientId, createdByName: sentBy, relatedType: RELATED, relatedId: visitId };
  const results = await Promise.all([
    ...booking.phones.map((toPhone) => sendManualSms({ ...shared, toPhone, body: booking.message.text })),
    ...booking.emails.map((toEmail) =>
      sendManualEmail({
        ...shared,
        toEmail,
        customerName: booking.customerName,
        subject: booking.message.subject,
        body: booking.message.email,
      })
    ),
  ]);
  return { error: results.some(Boolean) ? null : "It didn't send. Try again in a minute." };
}
