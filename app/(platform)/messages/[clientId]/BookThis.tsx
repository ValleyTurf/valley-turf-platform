"use client";

// On a message we already sent that has a day and time in it, until that visit
// is on the schedule.
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import type { BookingChoices } from "@/lib/bookFromText";
import type { TextBooking } from "@/lib/bookingText";
import BookStrip, { NOTHING_PICKED, toBooking } from "../BookStrip";
import { bookFromSent } from "../messageActions";

export default function BookThis({
  clientId,
  messageId,
  found,
  choices,
  today,
}: {
  clientId: string;
  messageId: string | null;
  found: TextBooking;
  choices: BookingChoices;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(NOTHING_PICKED);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 text-xs font-bold text-[#f0d98a] underline">
        Book This
      </button>
    );
  }
  return (
    <div className="mt-2 rounded-xl bg-white p-2 pt-0.5 text-[#174734]">
      <BookStrip choices={choices} found={found} picked={picked} today={today} onPick={setPicked} />
      <div className="mt-2 flex items-center justify-end gap-2">
        {error && <p className="min-w-0 flex-1 text-xs font-bold text-red-700">{error}</p>}
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "sm")}>
          Never Mind
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await bookFromSent(clientId, toBooking(choices, found, picked), messageId);
              if (result.error) setError(result.error);
              else setOpen(false);
            })
          }
          className={buttonClass("primary", "sm")}
        >
          {pending ? "Booking..." : "Book It"}
        </button>
      </div>
    </div>
  );
}
