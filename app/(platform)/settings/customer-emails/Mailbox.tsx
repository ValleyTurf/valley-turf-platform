"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/app/components/ui";
import type { FoundCustomer } from "@/lib/gmail";
import { finishMailbox, findEmails, saveEmails, startMailbox } from "./actions";

const SAVE_SIZE = 40;
const count = (n: number) => n.toLocaleString("en-US");
const LOST = { error: "Lost the connection. Try again." } as const;

// Google's own message links to the page where the Gmail API is turned on.
function ErrorText({ text }: { text: string }) {
  const link = text.match(/https:\/\/console\.[^\s]+/)?.[0].replace(/[.,]$/, "");
  return (
    <p className="mt-3 text-sm font-semibold text-red-700">
      {link ? (
        <>
          The Gmail API is off in your Google project.{" "}
          <a href={link} target="_blank" rel="noopener noreferrer" className="underline">
            Turn it on here
          </a>
          , wait a minute, and try again.
        </>
      ) : (
        text
      )}
    </p>
  );
}

export default function Mailbox({ mailbox, started }: { mailbox: string; started: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<FoundCustomer[] | null>(null);
  const [out, setOut] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<number | null>(null);

  function fail(text: string) {
    setError(text);
    setBusy(null);
  }

  async function find() {
    setError(null);
    setDone(null);
    setBusy("Looking");
    const people = new Map<string, FoundCustomer>();
    for (let at = 0, total = 1; at < total; ) {
      const result = await findEmails(mailbox, at).catch(() => LOST);
      if (result.error !== null) return fail(result.error);
      // Someone with two addresses is one line.
      for (const f of result.found) {
        const seen = people.get(f.clientId);
        people.set(f.clientId, seen ? { ...seen, ids: [...new Set([...seen.ids, ...f.ids])] } : f);
      }
      total = result.total;
      at += 60;
      setBusy(`Looking, ${count(Math.min(at, total))} of ${count(total)} customers`);
    }
    setFound([...people.values()].sort((a, b) => b.ids.length - a.ids.length));
    setBusy(null);
  }

  async function bringIn() {
    if (!found) return;
    setError(null);
    setBusy("Starting");
    const begun = await startMailbox(mailbox, [...out]).catch(() => LOST);
    if (begun.error !== null) return fail(begun.error);
    const ids = [...new Set(found.filter((f) => !out.has(f.clientId)).flatMap((f) => f.ids))];
    let saved = 0;
    for (let at = 0; at < ids.length; at += SAVE_SIZE) {
      setBusy(`Saving ${count(at)} of ${count(ids.length)}`);
      const result = await saveEmails(mailbox, ids.slice(at, at + SAVE_SIZE)).catch(() => LOST);
      if (result.error !== null) return fail(`${result.error} It's safe to start again.`);
      saved += result.saved;
    }
    const finished = await finishMailbox(mailbox).catch(() => LOST);
    if (finished.error !== null) return fail(finished.error);
    setDone(saved);
    setFound(null);
    setBusy(null);
    router.refresh();
  }

  const kept = found?.filter((f) => !out.has(f.clientId)) ?? [];
  const total = new Set(kept.flatMap((f) => f.ids)).size;

  return (
    <div>
      {!found && (
        <button type="button" disabled={busy !== null} onClick={find} className={buttonClass(started ? "secondary" : "primary")}>
          {busy ?? (started ? "Look again" : "Find customer emails")}
        </button>
      )}
      {done !== null && <p className="mt-3 text-sm font-semibold text-green-700">{count(done)} emails are in.</p>}
      {found && found.length === 0 && <p className="text-sm">No emails with customers in this mailbox.</p>}
      {found && found.length > 0 && (
        <>
          <p className="text-sm font-semibold">Uncheck anyone whose email isn&apos;t business, like friends and family.</p>
          <ul className="mt-3 max-h-96 divide-y divide-[#ece8dc] overflow-y-auto rounded-xl border border-[#ece8dc]">
            {found.map((f) => (
              <li key={f.clientId}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!out.has(f.clientId)}
                    disabled={busy !== null}
                    onChange={() =>
                      setOut((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(f.clientId)) next.add(f.clientId);
                        return next;
                      })
                    }
                    className="h-4 w-4 accent-[#174734]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{f.name}</span> <span className="break-all text-[#6b705c]">{f.email}</span>
                  </span>
                  <span className="tabular-nums text-[#6b705c]">{count(f.ids.length)}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy !== null || total === 0} onClick={bringIn} className={buttonClass("primary")}>
              {busy ?? `Bring in ${count(total)} emails`}
            </button>
            {busy === null && (
              <button type="button" onClick={() => setFound(null)} className={buttonClass("ghost", "sm")}>
                Cancel
              </button>
            )}
          </div>
          {busy && <p className="mt-2 text-xs text-[#6b705c]">Keep this page open</p>}
        </>
      )}
      {error && <ErrorText text={error} />}
    </div>
  );
}
