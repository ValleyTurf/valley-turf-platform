"use client";

// People who typed a phone or email on the website quote form and left
// without sending it. For a personal call or email only: they did not ask
// for texts, so there is no text button here.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import BusinessCallButton from "@/app/components/BusinessCallButton";
import { MailIcon, PhoneCallIcon } from "@/app/components/icons";
import { Card, buttonClass } from "@/app/components/ui";
import { addDraftAsLead, dismissDraft } from "./draftActions";

export type UnfinishedQuote = {
  id: string;
  name: string;
  phone: string | null;
  canCall: boolean;
  email: string | null;
  details: string;
  notes: string | null;
  when: string;
};

export default function UnfinishedQuotes({ drafts }: { drafts: UnfinishedQuote[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (id: string, action: (id: string) => Promise<{ error: string | null }>) => {
    setBusy(id);
    setError(null);
    startTransition(async () => {
      const result = await action(id);
      if (result.error) setError(result.error);
      else router.refresh();
      setBusy(null);
    });
  };

  return (
    <Card title={`Didn't finish the quote form (${drafts.length})`} icon="file-clock" padded={false} className="mt-4">
      {error && <p className="px-5 pt-3 text-sm font-semibold text-red-700">{error}</p>}
      <ul className="grid xl:grid-cols-2">
        {drafts.map((d) => (
          <li key={d.id} className="flex flex-col gap-3 border-b border-[#f0ece2] px-5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate font-semibold">{d.name}</p>
              <p className="break-words text-sm text-[#6b705c]">{[d.phone, d.email].filter(Boolean).join(" · ")}</p>
              <p className="text-xs text-[#6b705c]">{[d.when, d.details].filter(Boolean).join(" · ")}</p>
              {d.notes && <p className="mt-1 text-sm">&quot;{d.notes}&quot;</p>}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {d.phone && d.canCall && (
                <BusinessCallButton phone={d.phone} className={buttonClass("secondary", "sm")}>
                  <PhoneCallIcon size={15} /> Call
                </BusinessCallButton>
              )}
              {d.email && (
                <a href={`mailto:${d.email}`} className={buttonClass("secondary", "sm")}>
                  <MailIcon size={15} /> Email
                </a>
              )}
              <button type="button" disabled={busy === d.id} onClick={() => run(d.id, addDraftAsLead)} className={buttonClass("primary", "sm")}>
                Add as lead
              </button>
              <button type="button" disabled={busy === d.id} onClick={() => run(d.id, dismissDraft)} className={buttonClass("ghost", "sm")}>
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
