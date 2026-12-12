"use client";

// Vacation hold card on the customer page (migration 140). Pick the days
// they're away: their recurring visits in that window come off the
// schedule and service picks back up on its own after the end date.
import { useState, useTransition } from "react";
import { addVacationHold, endVacationHoldAction } from "./actions";

export type VacationHoldView = {
  id: string;
  range: string;
  status: "upcoming" | "active";
  reason: string | null;
  visitsRemoved: number;
};

export default function VacationHoldCard({
  jobberClientId,
  holds,
  today,
  canEdit,
  hasRecurringJob,
}: {
  jobberClientId: string;
  holds: VacationHoldView[];
  today: string;
  canEdit: boolean;
  hasRecurringJob: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (holds.length === 0 && (!canEdit || !hasRecurringJob)) return null;

  function save() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await addVacationHold(jobberClientId, { startDate, endDate, reason });
      if (result.error) {
        setError(result.error);
      } else {
        setMessage(result.message);
        setOpen(false);
        setStartDate("");
        setEndDate("");
        setReason("");
      }
    });
  }

  function end(holdId: string, status: "upcoming" | "active") {
    const prompt =
      status === "active"
        ? "End this hold now? Their remaining visits in the window go back on the schedule."
        : "Remove this hold? The visits in that window go back on the schedule.";
    if (!window.confirm(prompt)) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await endVacationHoldAction(jobberClientId, holdId);
      if (result.error) setError(result.error);
      else setMessage(result.message);
    });
  }

  return (
    <section className="rounded-2xl bg-white p-5 shadow">
      <h2 className="text-lg font-bold">Vacation hold</h2>

      {holds.length === 0 ? (
        <p className="mt-2 text-sm text-[#5c614f]">
          Away for a while? Pause their recurring visits between two dates. Service starts again on its own after.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {holds.map((hold) => (
            <li key={hold.id} className="rounded-xl border border-[#e4dfd0] bg-[#fbf8ef] p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{hold.range}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    hold.status === "active" ? "bg-[#fde7c2] text-[#8a5a00]" : "bg-[#e4efe8] text-[#174734]"
                  }`}
                >
                  {hold.status === "active" ? "On hold now" : "Upcoming"}
                </span>
              </div>
              {hold.reason && <p className="mt-1 text-[#5c614f]">{hold.reason}</p>}
              <p className="mt-1 text-xs text-[#6b705c]">
                {hold.visitsRemoved} visit{hold.visitsRemoved === 1 ? "" : "s"} taken off. Pay-ahead autopay will not charge that month on its own; you get an alert instead.
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => end(hold.id, hold.status)}
                  disabled={isPending}
                  className="mt-2 text-xs font-bold text-[#a33] underline disabled:opacity-50"
                >
                  {hold.status === "active" ? "End hold now" : "Remove hold"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && hasRecurringJob && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 min-h-[44px] rounded-xl border border-[#174734] px-4 py-2 text-sm font-bold text-[#174734] hover:bg-[#f7f6f1]"
        >
          + Add hold
        </button>
      )}

      {open && (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-bold text-[#5c614f]">
              First day away
              <input
                type="date"
                value={startDate}
                min={today}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-2 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-bold text-[#5c614f]">
              Last day away
              <input
                type="date"
                value={endDate}
                min={startDate || today}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-2 py-2 text-sm"
              />
            </label>
          </div>
          <input
            type="text"
            value={reason}
            maxLength={200}
            placeholder="Note (optional), e.g. Out of town for the holidays"
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-[#d9d4c6] px-2 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={isPending || !startDate || !endDate}
              className="min-h-[44px] rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              {isPending ? "Saving..." : "Save hold"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-[44px] rounded-xl px-3 py-2 text-sm font-bold text-[#5c614f]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-sm font-semibold text-[#a33]">{error}</p>}
      {message && <p className="mt-2 text-sm font-semibold text-[#174734]">{message}</p>}
    </section>
  );
}
