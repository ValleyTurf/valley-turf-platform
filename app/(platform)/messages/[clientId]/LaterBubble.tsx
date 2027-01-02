"use client";

// A message that hasn't gone out yet, or was held back, in the conversation.
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { fromPhoenixInput, toPhoenixInput } from "@/lib/sendLaterLogic";
import { cancelLater, changeLater, sendNow } from "../messageActions";

export default function LaterBubble({
  message,
}: {
  message: { id: string; body: string; sendAt: string; when: string; kind: string; problem: string | null; booked: boolean };
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(message.body);
  const [at, setAt] = useState(toPhoenixInput(message.sendAt));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (work: () => Promise<{ error: string | null }>) =>
    start(async () => {
      const result = await work();
      setError(result.error);
      if (!result.error) setEditing(false);
    });
  const link = "font-bold text-[#8a6a14] underline disabled:opacity-50";

  return (
    <div className="ml-auto w-fit max-w-[85%] rounded-2xl border-[1.5px] border-dashed border-[#d4af37] bg-[#fffdf5] px-4 py-3 text-sm">
      {editing ? (
        <div className="w-[min(26rem,70vw)] space-y-2">
          <textarea
            rows={3}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-label="Message"
            className="w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={at}
              onChange={(event) => setAt(event.target.value)}
              aria-label="Day and time"
              className="rounded-lg border border-[#d9d4c6] bg-white px-2 py-1.5"
            />
            <button
              type="button"
              disabled={pending || !fromPhoenixInput(at)}
              onClick={() => run(() => changeLater(message.id, body, fromPhoenixInput(at)!))}
              className={buttonClass("primary", "sm")}
            >
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className={buttonClass("ghost", "sm")}>
              Never Mind
            </button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap break-words">{message.body}</p>
      )}
      <p className={`mt-1 text-xs ${message.problem ? "font-bold text-red-700" : "text-[#6b705c]"}`}>
        {message.problem ? `On hold: ${message.problem}` : `${message.kind}, goes out ${message.when}`}
        {message.booked && ". The visit is already booked"}
      </p>
      {!editing && (
        <p className="mt-1.5 flex gap-3 text-xs">
          <button type="button" disabled={pending} onClick={() => setEditing(true)} className={link}>
            Change
          </button>
          <button type="button" disabled={pending} onClick={() => run(() => sendNow(message.id))} className={link}>
            Send Now
          </button>
          <button type="button" disabled={pending} onClick={() => run(() => cancelLater(message.id))} className={link}>
            Cancel
          </button>
        </p>
      )}
      {error && <p className="mt-1 text-xs font-bold text-red-700">{error}</p>}
    </div>
  );
}
