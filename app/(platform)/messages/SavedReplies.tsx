"use client";

// Messages saved to use again. {first_name} becomes each person's own.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createSavedReply, deleteSavedReply } from "./[clientId]/replyActions";

export type SavedReply = { id: string; title: string; body: string };

export default function SavedReplies({
  replies,
  body,
  disabled,
  canChange = true,
  onUse,
}: {
  replies: SavedReply[];
  // What's written now, which can be saved too.
  body: string;
  disabled: boolean;
  canChange?: boolean;
  onUse: (body: string) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const off = disabled || pending;

  const run = (work: () => Promise<{ error: string | null }>) =>
    start(async () => {
      const result = await work();
      setError(result.error);
      if (!result.error) router.refresh();
    });

  return (
    <>
      {replies.length > 0 && <span className="ml-1 text-xs text-[#6b705c]">Saved:</span>}
      {replies.map((reply) => (
        <span key={reply.id} className="inline-flex overflow-hidden rounded-full border border-[#d8d3c6] bg-white text-xs font-semibold">
          <button
            type="button"
            disabled={off}
            title={reply.body}
            onClick={() => onUse(reply.body)}
            className="px-3 py-1 transition hover:bg-[#f7f6f1]"
          >
            {reply.title}
          </button>
          {editing && (
            <button
              type="button"
              disabled={off}
              aria-label={`Delete ${reply.title}`}
              onClick={() => window.confirm(`Delete the saved reply "${reply.title}"?`) && run(() => deleteSavedReply(reply.id))}
              className="border-l border-[#d8d3c6] px-2 text-red-700 hover:bg-red-50"
            >
              &times;
            </button>
          )}
        </span>
      ))}
      {canChange && body.trim() && !replies.some((reply) => reply.body === body.trim()) && (
        <button
          type="button"
          disabled={off}
          onClick={() => {
            const title = window.prompt("Name this saved reply:");
            if (title?.trim()) run(() => createSavedReply(title, body));
          }}
          className="rounded-full border border-dashed border-[#9c7a20] px-3 py-1 text-xs font-semibold text-[#9c7a20] hover:bg-[#faf4e3]"
        >
          + Save This One
        </button>
      )}
      {canChange && replies.length > 0 && (
        <button type="button" onClick={() => setEditing(!editing)} className="text-xs font-semibold text-[#6b705c] hover:underline">
          {editing ? "Done" : "Edit list"}
        </button>
      )}
      {error && <span className="text-xs font-semibold text-red-700">{error}</span>}
    </>
  );
}
