"use client";

// Step 2 of app/(platform)/campaigns/page.tsx -- the audience filters
// above this are plain server-rendered links (same searchParams pattern
// as /customers), but composing + sending needs client-side pending/
// error/result state (see actions.ts's header comment for why), so this
// one piece is its own client component.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/Link";
import { sendCampaignAction } from "./actions";
import type { CampaignChannel, CampaignFilters } from "@/lib/promoCampaigns";

// The CRM normally sends about ten emails a day. A sudden pile of them can
// land everything, invoices included, in spam.
const DAILY_BATCH = 50;

export default function CampaignComposeForm({
  filters,
  audienceCount: matched,
  emailOnly,
  hasMailingAddress,
  last,
}: {
  filters: CampaignFilters;
  audienceCount: number;
  // People who never agreed to texts.
  emailOnly: boolean;
  hasMailingAddress: boolean;
  // What this audience was sent before, ready for the next batch.
  last: { name: string; subject: string; body: string } | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(last?.name ?? "");
  const [channels, setChannels] = useState<CampaignChannel[]>(["email"]);
  const [subject, setSubject] = useState(last?.subject ?? "");
  const [batch, setBatch] = useState(String(DAILY_BATCH));
  const [body, setBody] = useState(last?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    sentCount: number;
    failedCount: number;
    recipientCount: number;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const limit = batch === "all" ? null : Number(batch);
  const audienceCount = limit ? Math.min(limit, matched) : matched;

  function toggleChannel(channel: CampaignChannel) {
    if (channel === "email" && batch === "all") setBatch(String(DAILY_BATCH));
    setChannels((prev) =>
      prev.includes(channel)
        ? prev.filter((c) => c !== channel)
        : [...prev, channel]
    );
  }

  function handleSend() {
    setError(null);
    setResult(null);

    if (channels.length === 0) {
      setError("Pick at least one channel (email or text).");
      return;
    }

    if (channels.includes("email") && !subject.trim()) {
      setError("Write a subject line for the email.");
      return;
    }

    if (!body.trim()) {
      setError("Write a message before sending.");
      return;
    }

    // Same window.confirm mechanism app/components/ConfirmSubmitButton.tsx
    // wraps for a native <form action> submit button -- this button isn't
    // one (it calls the server action directly via useTransition so the
    // page can show an inline pending/result state instead of a full
    // redirect), so the confirm is inline here instead.
    const confirmMessage = `Send "${
      name.trim() || "this campaign"
    }" to ${audienceCount} customer${
      audienceCount === 1 ? "" : "s"
    }? This can't be undone.`;

    if (!window.confirm(confirmMessage)) {
      return;
    }

    startTransition(async () => {
      const outcome = await sendCampaignAction({
        name: name.trim(),
        channels,
        subject: subject.trim(),
        body: body.trim(),
        filters,
        limit,
      });

      if (outcome.error) {
        setError(outcome.error);
        return;
      }

      setResult({
        sentCount: outcome.sentCount ?? 0,
        failedCount: outcome.failedCount ?? 0,
        recipientCount: outcome.recipientCount ?? 0,
      });
      router.refresh();
    });
  }

  return (
    <div className="mt-4 space-y-3">
      <input
        type="text"
        placeholder='Campaign name (internal only, e.g. "Spring Startup 2027")'
        value={name}
        onChange={(event) => setName(event.target.value)}
        disabled={isPending}
        className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 disabled:opacity-60"
      />

      <div className="flex gap-5 text-sm font-semibold text-[#174734]">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={channels.includes("email")}
            onChange={() => toggleChannel("email")}
            disabled={isPending}
          />
          Email
        </label>
        {!emailOnly && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={channels.includes("sms")}
              onChange={() => toggleChannel("sms")}
              disabled={isPending}
            />
            Text
          </label>
        )}
      </div>

      {channels.includes("email") && (
        <input
          type="text"
          placeholder="Subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          disabled={isPending}
          className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 disabled:opacity-60"
        />
      )}

      <textarea
        rows={6}
        placeholder="Write your message…"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        disabled={isPending}
        className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 disabled:opacity-60"
      />

      {channels.includes("email") && !hasMailingAddress && (
        <p className="rounded-lg bg-[#faf4e3] px-3 py-2 text-sm font-semibold text-[#9c7a20]">
          Add a mailing address in{" "}
          <Link href="/settings/business" className="underline">
            Business Details
          </Link>{" "}
          first. Marketing emails have to show one, and a PO box is fine.
        </p>
      )}

      {error && (
        <p className="text-sm font-semibold text-[#991b1b]">{error}</p>
      )}

      {result && (
        <p className="text-sm font-semibold text-[#166534]">
          Sent to {result.sentCount} of {result.recipientCount} customers
          {result.failedCount > 0
            ? ` (${result.failedCount} failed — check Contact History for details)`
            : ""}
          .
        </p>
      )}

      <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        Send to
        <select
          value={batch}
          onChange={(event) => setBatch(event.target.value)}
          disabled={isPending}
          className="rounded-lg border border-[#d9d4c6] bg-white px-2 py-1.5 text-sm"
        >
          <option value="25">the next 25</option>
          <option value="50">the next 50</option>
          <option value="75">the next 75</option>
          {!channels.includes("email") && <option value="all">everyone ({matched})</option>}
        </select>
        <span className="font-normal text-[#6b705c]">50 emails a day keeps your invoices out of spam. Send again tomorrow and it picks up where it stopped.</span>
      </label>

      <button
        type="button"
        onClick={handleSend}
        disabled={isPending || audienceCount === 0 || (channels.includes("email") && !hasMailingAddress)}
        className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
      >
        {isPending
          ? "Sending…"
          : `Send to ${audienceCount} Customer${audienceCount === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
