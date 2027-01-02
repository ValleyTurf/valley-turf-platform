"use client";

// The box for writing to a customer: text or email, saved replies, now or
// later, and booking the visit when the message has a day and time in it
// (lib/bookingText.ts).
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import type { BookingChoices } from "@/lib/bookFromText";
import { alreadyBooked, findBooking, timeLabel } from "@/lib/bookingText";
import { shortDay } from "@/lib/shortDay";
import type { Channel } from "@/lib/staffMessages";
import BookStrip, { NOTHING_PICKED, toBooking } from "../BookStrip";
import LaterMenu from "../LaterMenu";
import { sendMessage } from "../messageActions";
import SavedReplies, { type SavedReply } from "../SavedReplies";

export default function Composer({
  clientId,
  firstName,
  savedReplies,
  channels,
  choices,
  today,
  books,
  keepsReplies,
}: {
  clientId: string;
  firstName: string | null;
  savedReplies: SavedReply[];
  // What's on file. Text comes first (Ryan, 2026-12-10).
  channels: { sms: boolean; email: boolean };
  choices: BookingChoices;
  today: string;
  // Can put visits on the schedule, and change the saved replies.
  books: boolean;
  keepsReplies: boolean;
}) {
  const [body, setBody] = useState("");
  const [channel, setChannel] = useState<Channel>(!channels.sms && channels.email ? "email" : "sms");
  const [picked, setPicked] = useState(NOTHING_PICKED);
  const [bookLater, setBookLater] = useState(true);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, start] = useTransition();

  const read = books ? findBooking(body, today) : null;
  const booked = read !== null && alreadyBooked(choices.options, read);
  const found = booked ? null : read;
  const ready = body.trim().length > 0 && !pending;

  function send(withVisit: boolean, sendAt: string | null = null) {
    setNote(null);
    start(async () => {
      const { error } = await sendMessage({
        clientId,
        channel,
        body,
        sendAt,
        booking: withVisit && found ? toBooking(choices, found, picked) : null,
      });
      if (error) {
        setNote({ text: error, bad: true });
        // The visit is on the schedule by then; sending again mustn't add another.
        if (!error.startsWith("The visit is booked")) return;
      } else setNote({ text: sendAt ? "Saved to go out later." : withVisit ? "Sent and booked." : "Sent.", bad: false });
      if (!error) setBody("");
      setPicked(NOTHING_PICKED);
    });
  }

  const only = (
    <button
      key="only"
      type="button"
      disabled={!ready}
      onClick={() => send(false)}
      className={`${buttonClass(found && !found.asking ? "secondary" : "primary", "sm")} max-sm:px-2.5`}
    >
      {pending ? "Sending..." : found ? "Send Only" : "Send"}
    </button>
  );
  const both = found && (
    <button
      key="both"
      type="button"
      disabled={!ready}
      onClick={() => send(true)}
      className={`${buttonClass(found.asking ? "secondary" : "primary", "sm")} max-sm:px-2.5`}
    >
      {pending ? "Sending..." : "Send and Book"}
    </button>
  );

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {(["sms", "email"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={channel === kind}
            disabled={pending || !channels[kind]}
            title={channels[kind] ? undefined : kind === "sms" ? "No phone number on file" : "No email address on file"}
            onClick={() => setChannel(kind)}
            className={`rounded-full border px-3 py-1 text-xs font-bold transition disabled:opacity-40 ${
              channel === kind ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] hover:border-[#174734]"
            }`}
          >
            {kind === "sms" ? "Text" : "Email"}
          </button>
        ))}
        <SavedReplies
          replies={savedReplies}
          body={body}
          disabled={pending}
          canChange={keepsReplies}
          onUse={(text) => setBody(text.replace(/\{first_name\}/gi, firstName || "there"))}
        />
      </div>

      <textarea
        rows={2}
        value={body}
        disabled={pending}
        onChange={(event) => {
          setBody(event.target.value);
          setNote(null);
        }}
        placeholder={`${channel === "sms" ? "Text" : "Email"} ${firstName ?? "them"}...`}
        aria-label="Message"
        className="block field-sizing-content max-h-60 min-h-[4.25rem] w-full resize-none rounded-xl border border-[#d8d3c6] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 disabled:opacity-60"
      />

      {found && <BookStrip choices={choices} found={found} picked={picked} today={today} onPick={setPicked} />}
      {read && booked && (
        <p className="mt-1.5 text-xs font-semibold text-green-700">
          Already on the schedule for {shortDay(read.day, today)}, {timeLabel(read.time)}.
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
        {note && <p className={`min-w-0 flex-1 text-xs font-semibold ${note.bad ? "text-red-700" : "text-green-700"}`}>{note.text}</p>}
        <LaterMenu disabled={!ready} onPick={(sendAt) => send(found !== null && !found.asking && bookLater, sendAt)}>
          {found && !found.asking && (
            <label className="flex items-center gap-2 border-b border-[#eee9dc] bg-[#fffdf5] px-4 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={bookLater}
                onChange={(event) => setBookLater(event.target.checked)}
                className="h-4 w-4 accent-[#174734]"
              />
              Book the visit now
            </label>
          )}
        </LaterMenu>
        {found?.asking ? [both, only] : [only, both]}
      </div>
    </div>
  );
}
