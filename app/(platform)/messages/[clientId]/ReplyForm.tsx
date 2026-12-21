"use client";

// Reply box for the customer message thread -- now with an Email/Text
// toggle (Ryan's request: "I can email people, but not text message").
// Defaults to Email since that's the original behavior and every inbound
// thread here started as an email reply; Text becomes the obvious choice
// once a customer's been texting in instead. Whichever is selected picks
// which of the two bound server actions (page.tsx passes both) actually
// gets called -- same onSubmit shape either way, so this component
// doesn't need to know anything about how each channel sends.
import { useState, useTransition } from "react";
import { MailIcon, MessageSquareIcon } from "@/app/components/icons";
import { useRouter } from "next/navigation";
import { createSavedReply, deleteSavedReply } from "./replyActions";

export type SavedReply = { id: string; title: string; body: string };

// {first_name} becomes the customer's first name, so one saved reply
// works for everyone. Falls back to "there" when there is no name.
function fillSavedReply(body: string, firstName: string | null): string {
  return body.replace(/\{first_name\}/gi, firstName || "there");
}

type ReplyChannel = "email" | "sms";

export function ReplyForm({
  onSubmitEmail,
  onSubmitSms,
  savedReplies = [],
  firstName = null,
  defaultChannel = "sms",
}: {
  // Both already bound to jobberClientId via .bind() in page.tsx -- this
  // component only ever supplies the FormData argument.
  onSubmitEmail: (formData: FormData) => Promise<{ error: string | null }>;
  onSubmitSms: (formData: FormData) => Promise<{ error: string | null }>;
  savedReplies?: SavedReply[];
  firstName?: string | null;
  // Text by default (Ryan, 2026-12-10); email when the customer has no
  // phone number on file.
  defaultChannel?: ReplyChannel;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [managing, setManaging] = useState(false);
  const [channel, setChannel] = useState<ReplyChannel>(defaultChannel);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ReplyChannel | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    setSent(null);

    const submit = channel === "email" ? onSubmitEmail : onSubmitSms;

    startTransition(async () => {
      const result = await submit(formData);

      if (result.error) {
        setError(result.error);
        return;
      }

      setBody("");
      setSent(channel);
      router.refresh();
    });
  }

  return (
    <>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setChannel("email")}
          disabled={isPending}
          className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
            channel === "email"
              ? "border-[#174734] bg-[#174734] text-white"
              : "border-[#d8d3c6] text-[#174734] hover:border-[#9c7a20]"
          }`}
        >
          <MailIcon size={13} className="mr-1 inline -translate-y-px" />Email
        </button>
        <button
          type="button"
          onClick={() => setChannel("sms")}
          disabled={isPending}
          className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
            channel === "sms"
              ? "border-[#174734] bg-[#174734] text-white"
              : "border-[#d8d3c6] text-[#174734] hover:border-[#9c7a20]"
          }`}
        >
          <MessageSquareIcon size={13} className="mr-1 inline -translate-y-px" />Text
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {savedReplies.map((reply) => (
          <span
            key={reply.id}
            className="inline-flex items-center overflow-hidden rounded-full border border-[#d8d3c6] bg-white text-xs font-semibold text-[#174734]"
          >
            <button
              type="button"
              disabled={isPending}
              onClick={() => setBody(fillSavedReply(reply.body, firstName))}
              title={reply.body}
              className="px-3 py-1 transition hover:bg-[#f7f6f1]"
            >
              {reply.title}
            </button>
            {managing && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (!window.confirm(`Delete the saved reply "${reply.title}"?`)) return;
                  startTransition(async () => {
                    const result = await deleteSavedReply(reply.id);
                    if (result.error) setError(result.error);
                    else router.refresh();
                  });
                }}
                className="border-l border-[#d8d3c6] px-2 py-1 text-red-600 hover:bg-red-50"
                aria-label={`Delete ${reply.title}`}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {body.trim() && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              const title = window.prompt("Name this saved reply:");
              if (!title?.trim()) return;
              startTransition(async () => {
                const result = await createSavedReply(title, body);
                if (result.error) setError(result.error);
                else router.refresh();
              });
            }}
            className="rounded-full border border-dashed border-[#9c7a20] px-3 py-1 text-xs font-semibold text-[#9c7a20] hover:bg-[#faf4e3]"
          >
            + Save this as a reply
          </button>
        )}
        {savedReplies.length > 0 && (
          <button
            type="button"
            onClick={() => setManaging((value) => !value)}
            className="text-xs font-semibold text-[#6b705c] hover:underline"
          >
            {managing ? "Done" : "Edit list"}
          </button>
        )}
      </div>

      <form action={handleSubmit} className="mt-2 flex gap-3">
        <textarea
          name="body"
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          required
          placeholder={channel === "email" ? "Type a reply..." : "Type a text..."}
          disabled={isPending}
          className="block w-full rounded-xl border border-[#d8d3c6] bg-white px-4 py-3 text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isPending}
          className="shrink-0 rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
        >
          {isPending ? "Sending…" : channel === "email" ? "Reply" : "Text"}
        </button>
      </form>
      {error && (
        <p className="mt-2 text-xs font-semibold text-[#991b1b]">{error}</p>
      )}
      {sent && !error && (
        <p className="mt-2 text-xs font-semibold text-green-700">
          Reply sent by {sent === "email" ? "email" : "text"}.
        </p>
      )}
    </>
  );
}
