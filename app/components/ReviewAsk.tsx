"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markReview, sendReviewAsk, type ReviewMark } from "@/lib/reviewActions";

const QUIET = "whitespace-nowrap rounded-lg border border-[#d8d3c6] bg-white px-3 py-1.5 text-xs font-bold text-[#174734] hover:border-[#d4af37] disabled:opacity-60";

// The message to check and send, with the ways to pass on asking.
export function ReviewAsk({ clientId, message, visitId, onDone }: { clientId: string; message: string; visitId?: string; onDone?: () => void }) {
  const router = useRouter();
  const [body, setBody] = useState(message);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const run = (action: () => Promise<{ error: string | null }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (result.error) return setError(result.error);
      onDone?.();
      router.refresh();
    });
  const mark = (to: ReviewMark) => run(() => markReview(clientId, to));

  return (
    <div className="space-y-2 py-1.5">
      <textarea
        aria-label="Message"
        rows={5}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        disabled={busy}
        className="w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm font-normal outline-none focus:border-[#d4af37]"
      />
      {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run(() => sendReviewAsk(clientId, body))} className="whitespace-nowrap rounded-lg bg-[#174734] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#226246] disabled:opacity-60">
          {busy ? "One moment..." : "Send"}
        </button>
        {visitId && (
          <button type="button" disabled={busy} onClick={() => mark({ skipVisit: visitId })} className={QUIET}>
            Not This Time
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => mark("never")} className={QUIET}>
          Never Ask
        </button>
        <button type="button" disabled={busy} onClick={() => mark("left")} className={QUIET}>
          Already Left One
        </button>
      </div>
    </div>
  );
}

// Takes a customer back off "left a review", "asked" or "never ask".
export function UndoReview({ clientId, label = "Undo", onDone }: { clientId: string; label?: string; onDone?: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      disabled={busy}
      title={error ?? undefined}
      onClick={() =>
        start(async () => {
          const result = await markReview(clientId, "clear");
          if (result.error) return setError(result.error);
          onDone?.();
          router.refresh();
        })
      }
      className="text-xs font-semibold text-[#6b705c] underline disabled:opacity-60"
    >
      {error ? "Try again" : label}
    </button>
  );
}
