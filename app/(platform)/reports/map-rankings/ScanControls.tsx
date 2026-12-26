"use client";

// The Scan now button and the list of searches.
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import { AREAS, MAX_PHRASES, type AreaKey } from "@/lib/mapRankingsLogic";
import { addPhrase, removePhrase, scanMap } from "./actions";

const pageFor = (phrase: string, area: AreaKey) =>
  `/reports/map-rankings?${new URLSearchParams({ phrase, area }).toString()}`;

export function ScanNow({ phrases }: { phrases: string[] }) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function scanAll() {
    setError(null);
    const jobs = phrases.flatMap((phrase) => (Object.keys(AREAS) as AreaKey[]).map((area) => ({ phrase, area })));
    for (const [i, job] of jobs.entries()) {
      setProgress(`Scanning ${i + 1} of ${jobs.length}`);
      const result = await scanMap(job.phrase, job.area).catch(() => ({ error: "Lost the connection. Try again." }));
      if (result.error) {
        setError(result.error);
        break;
      }
      // Show each map as it finishes.
      router.refresh();
    }
    setProgress(null);
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button type="button" disabled={progress !== null || phrases.length === 0} onClick={scanAll} className={buttonClass("primary")}>
        {progress ?? "Scan now"}
      </button>
      {progress && <p className="text-xs text-[#6b705c]">Keep this page open, about a minute or two</p>}
      {error && <p className="max-w-sm text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

export function Searches({ phrases, current, area }: { phrases: string[]; current: string; area: AreaKey }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<{ error: string | null }>) {
    setBusy(true);
    setError(null);
    const result = await work().catch(() => ({ error: "Couldn't save. Try again." }));
    setBusy(false);
    if (result.error) setError(result.error);
    return !result.error;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {phrases.map((phrase) => (
          <span key={phrase} className="inline-flex items-center gap-1">
            <Link href={pageFor(phrase, area)} className={buttonClass(phrase === current ? "primary" : "secondary", "sm")}>
              {phrase}
            </Link>
            {editing && phrases.length > 1 && (
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${phrase}`}
                onClick={async () => {
                  if (await run(() => removePhrase(phrase))) {
                    if (phrase === current) router.push(pageFor(phrases.find((p) => p !== phrase)!, area));
                  }
                }}
                className="rounded-full px-2 py-1 text-sm font-bold text-red-700 hover:bg-red-50"
              >
                ×
              </button>
            )}
          </span>
        ))}
        <button type="button" onClick={() => setEditing((on) => !on)} className={buttonClass("ghost", "sm")}>
          {editing ? "Done" : "Edit searches"}
        </button>
      </div>
      {editing && phrases.length < MAX_PHRASES && (
        <form
          className="flex max-w-md gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => addPhrase(draft))) setDraft("");
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={60}
            placeholder="dog urine turf treatment"
            aria-label="New search"
            className="min-w-0 flex-1 rounded-xl border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37]"
          />
          <button type="submit" disabled={busy || !draft.trim()} className={buttonClass("primary", "sm")}>
            Add
          </button>
        </form>
      )}
      {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

type Choice = { value: string; label: string };

// A dropdown that opens the page with one thing changed. `hrefs` lines up
// with `choices`.
export function PagePicker({ label, value, choices, hrefs }: { label: string; value: string; choices: Choice[]; hrefs: string[] }) {
  const router = useRouter();
  if (choices.length < 2) return null;
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">
      {label}
      <select
        value={value}
        onChange={(event) => router.push(hrefs[choices.findIndex((c) => c.value === event.target.value)], { scroll: false })}
        className="rounded-xl border border-[#d9d4c6] bg-white px-3 py-1.5 text-sm font-semibold"
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
