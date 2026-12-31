"use server";

import { loadBooking, sendBooking } from "@/lib/bookingConfirmation";
import { getCurrentUser } from "@/lib/currentUser";
import { formatDateOnly } from "@/lib/format";

export type BookingStatus = { sentOn: string | null; canSend: boolean; moved: boolean; to: string; preview: string };

export async function getBookingStatus(visitId: string): Promise<BookingStatus | null> {
  if (!(await getCurrentUser())) return null;
  const booking = await loadBooking(visitId);
  if (!booking) return null;
  return {
    sentOn: booking.sentAt ? formatDateOnly(booking.sentAt) : null,
    canSend: booking.canSend,
    moved: booking.moved,
    to: [booking.phones.length > 0 && "text", booking.emails.length > 0 && "email"].filter(Boolean).join(" and "),
    preview: booking.phones.length > 0 ? booking.message.text : booking.message.email,
  };
}

export async function sendBookingConfirmation(visitId: string): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  if (!actor) return { error: "You must be signed in to send this." };
  return sendBooking(visitId, actor.name);
}
