"use client";

// Shows up on a visit more than 4 days out (lib/bookingConfirmation.ts).
// Looks itself up, so it can go anywhere there's a visit.
import { useAccess } from "@/app/components/AccessProvider";
import { useEffect, useState, useTransition } from "react";
import { getBookingStatus, sendBookingConfirmation, type BookingStatus } from "@/lib/bookingConfirmationActions";

export default function BookingConfirmationButton({ visitId, className = "" }: { visitId: string; className?: string }) {
  const { can } = useAccess();
  const [status, setStatus] = useState<BookingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    getBookingStatus(visitId)
      .then((result) => current && setStatus(result))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [visitId]);

  if (!status || (!status.sentOn && !(status.canSend && can("messages_send")))) return null;

  function send() {
    if (!status || !confirm(`Send this by ${status.to}?\n\n${status.preview}`)) return;
    setError(null);
    startTransition(async () => {
      const result = await sendBookingConfirmation(visitId);
      setError(result.error);
      if (!result.error) setStatus(await getBookingStatus(visitId));
    });
  }

  return (
    <div className={className}>
      {status.sentOn ? (
        <p className="text-sm font-semibold text-green-700">✓ Booking confirmation sent {status.sentOn}</p>
      ) : (
        <button
          type="button"
          onClick={send}
          disabled={isPending}
          className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
        >
          {isPending ? "Sending..." : status.moved ? "Send the New Date" : "Send Booking Confirmation"}
        </button>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
