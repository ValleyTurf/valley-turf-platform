"use client";

// Autopay box, when a card or bank account is already saved: send the
// customer a link to replace it (e.g. after a declined charge). Goes out
// even if they're opted out of automated messages, since staff chose to
// send it.
import { useState, useTransition } from "react";
import { sendUpdateCardLinkToCustomer } from "./actions";

export default function UpdateCardLinkButton({
  jobberClientId,
  link,
  hasEmail,
  hasPhone,
}: {
  jobberClientId: string;
  link: string | null;
  hasEmail: boolean;
  hasPhone: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  const defaultChannel = hasEmail && hasPhone ? "both" : hasPhone ? "text" : "email";
  const [channel, setChannel] = useState<"email" | "text" | "both">(defaultChannel);

  function send() {
    const how = channel === "both" ? "text and email" : channel;
    if (!window.confirm(`Send this customer a link to update their card by ${how}?`)) return;

    setError(null);
    setSentTo(null);
    startTransition(async () => {
      const result = await sendUpdateCardLinkToCustomer(jobberClientId, channel);
      if (result.error) setError(result.error);
      else setSentTo(result.sentTo ?? []);
    });
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the link and copy it instead.");
    }
  }

  return (
    <div className="mt-4 border-t border-[#e7e2d5] pt-3">
      <p className="text-xs font-bold text-[#174734]">Card declined or expired?</p>
      <p className="mt-1 text-xs text-[#6b705c]">
        Send a link where they can change the card or add a bank account. Any unpaid invoice is paid once
        it&apos;s saved.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as "email" | "text" | "both")}
          className="rounded-lg border border-[#d8d3c6] bg-white px-2 py-1.5 text-xs"
        >
          {hasEmail && hasPhone && <option value="both">Text &amp; email</option>}
          {hasPhone && <option value="text">Text</option>}
          {hasEmail && <option value="email">Email</option>}
        </select>
        <button
          type="button"
          onClick={send}
          disabled={isPending || (!hasEmail && !hasPhone)}
          className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
        >
          {isPending ? "Sending..." : "Send link to update card"}
        </button>
        {link && (
          <button
            type="button"
            onClick={copy}
            className="rounded-lg border border-[#d8d3c6] bg-white px-3 py-1.5 text-xs font-bold text-[#6b705c]"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        )}
      </div>
      {!hasEmail && !hasPhone && (
        <p className="mt-2 text-xs text-[#9c7a20]">Add an email or phone (Property and notes tab, Contact Information) to send it.</p>
      )}
      {sentTo && <p className="mt-2 text-xs font-semibold text-green-700">Sent to {sentTo.join(" and ")}.</p>}
      {error && <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
