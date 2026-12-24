"use client";

// The "Turn off in Jobber" to-do list: customers who switched to native
// payments and still need their billing shut off in Jobber, newest first.
import { useState, useTransition } from "react";
import Link from "@/app/components/Link";
import { markJobberBillingOffAction } from "./actions";

export type JobberOffRow = {
  jobberClientId: string;
  name: string;
  switchedAt: string | null;
  cardLast4: string | null;
};

export type JobberDoneRow = {
  jobberClientId: string;
  name: string;
  doneAt: string;
};

function formatDay(iso: string | null): string {
  if (!iso) return "Date unknown";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export default function JobberOffList({
  todo,
  recentlyDone,
  available,
}: {
  todo: JobberOffRow[];
  recentlyDone: JobberDoneRow[];
  available: boolean;
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [restored, setRestored] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const visibleTodo = todo.filter((row) => !hidden.has(row.jobberClientId));
  const visibleDone = recentlyDone.filter((row) => !restored.has(row.jobberClientId));

  function markDone(ids: string[]) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await markJobberBillingOffAction(ids, true);
      if (result.error) {
        setError(result.error);
        return;
      }
      setHidden((current) => new Set([...current, ...ids]));
      if (ids.length > 1) setNotice(`${ids.length} customers marked done.`);
    });
  }

  function markAllOlder(row: JobberOffRow) {
    const index = visibleTodo.findIndex((r) => r.jobberClientId === row.jobberClientId);
    const ids = visibleTodo.slice(index).map((r) => r.jobberClientId);
    if (
      !window.confirm(
        `Mark ${row.name} and the ${ids.length - 1} older customer${ids.length - 1 === 1 ? "" : "s"} below as already turned off in Jobber?`
      )
    ) {
      return;
    }
    markDone(ids);
  }

  function undo(row: JobberDoneRow) {
    setError(null);
    startTransition(async () => {
      const result = await markJobberBillingOffAction([row.jobberClientId], false);
      if (result.error) {
        setError(result.error);
        return;
      }
      setRestored((current) => new Set(current).add(row.jobberClientId));
    });
  }

  return (
    <div className="mt-5">
      {!available && (
        <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          Run migration 133 in Supabase to turn this list on. Until then nothing can be marked done.
        </p>
      )}

      <div className="mb-3 rounded-2xl bg-white p-4 text-sm shadow">
        <p className="font-bold">How this works</p>
        <p className="mt-1 text-[#6b705c]">
          These customers saved a card or bank account and are on native payments, but Jobber may still
          be set to bill them. Open each in Jobber, turn off their automatic payments and recurring job
          billing, then click &quot;Done in Jobber.&quot; Newest are first. If you already handled the older ones,
          use &quot;This and older are done&quot; on the first one you already finished to clear the rest at once.
        </p>
      </div>

      {notice && <p className="mb-3 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">{notice}</p>}
      {error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

      <div className="overflow-hidden rounded-2xl bg-white shadow">
        {visibleTodo.length === 0 ? (
          <p className="p-5 text-sm text-[#6b705c]">Nothing left to turn off in Jobber.</p>
        ) : (
          <ul className="divide-y divide-[#f0eee6]">
            {visibleTodo.map((row) => (
              <li key={row.jobberClientId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/customers/${encodeURIComponent(row.jobberClientId)}`}
                    className="font-semibold text-[#174734]"
                  >
                    {row.name}
                  </Link>
                  <p className="text-xs text-[#6b705c]">
                    Switched {formatDay(row.switchedAt)}
                    {row.cardLast4 ? ` · Saved account ending ${row.cardLast4}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => markDone([row.jobberClientId])}
                  disabled={isPending || !available}
                  className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                >
                  Done in Jobber
                </button>
                <button
                  type="button"
                  onClick={() => markAllOlder(row)}
                  disabled={isPending || !available}
                  className="rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                >
                  This and older are done
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {visibleDone.length > 0 && (
        <div className="mt-5">
          <h2 className="text-sm font-bold">Recently marked done</h2>
          <div className="mt-2 overflow-hidden rounded-2xl bg-white shadow">
            <ul className="divide-y divide-[#f0eee6]">
              {visibleDone.map((row) => (
                <li key={row.jobberClientId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    {row.name}
                    <span className="ml-2 text-xs text-[#6b705c]">{formatDay(row.doneAt)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => undo(row)}
                    disabled={isPending}
                    className="text-xs font-bold text-[#7a5f12] disabled:opacity-40"
                  >
                    Undo
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
