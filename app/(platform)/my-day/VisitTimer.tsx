"use client";

// Small client island on an otherwise fully server-rendered page — the
// live-ticking elapsed display needs real client state (setInterval),
// which is the only reason My Day has any "use client" code at all. See
// actions.ts's startVisitTimer/stopVisitTimer for why Start/Stop is kept
// separate from the Mark Complete button next to it.
import { useCallback, useEffect, useState, useTransition } from "react";
import { startVisitTimer, stopVisitTimer } from "./actions";
import {
  QUEUE_CHANGED_EVENT,
  enqueueAction,
  pendingForCurrentUser,
  pendingForVisit,
} from "@/lib/offlineQueue";
import { definitelyOffline, isNetworkFailure, withNetworkTimeout } from "@/lib/offlineCall";
import { formatElapsedClock } from "@/lib/elapsedTime";

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}

// Starts/stops tapped with no signal are saved on the phone
// (lib/offlineQueue.ts) and sent later with the time they were tapped. Until
// then this applies them on top of what the server last said, so the timer
// still runs and stops on screen.
type LocalTimer = { running: boolean; startedAt: string | null; extraSeconds: number };

export default function VisitTimer({
  visitId,
  customerName,
  activeTimeLogId,
  activeStartedAt,
  loggedMinutes,
}: {
  visitId: string;
  customerName?: string | null;
  activeTimeLogId: string | null;
  activeStartedAt: string | null;
  loggedMinutes: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [local, setLocal] = useState<LocalTimer | null>(null);

  const recompute = useCallback(async () => {
    const pending = await pendingForVisit(visitId);
    const timerEvents = pending.filter(
      (item) => item.action.kind === "timer_start" || item.action.kind === "timer_stop"
    );

    if (timerEvents.length === 0) {
      setLocal(null);
      return;
    }

    const state: LocalTimer = {
      running: Boolean(activeTimeLogId),
      startedAt: activeStartedAt,
      extraSeconds: 0,
    };

    for (const item of timerEvents) {
      const at = item.action.at;
      if (item.action.kind === "timer_start" && !state.running) {
        state.running = true;
        state.startedAt = at;
      } else if (item.action.kind === "timer_stop" && state.running) {
        if (state.startedAt) {
          state.extraSeconds += Math.max(
            0,
            Math.floor((new Date(at).getTime() - new Date(state.startedAt).getTime()) / 1000)
          );
        }
        state.running = false;
        state.startedAt = null;
      }
    }

    setLocal(state);
  }, [visitId, activeTimeLogId, activeStartedAt]);

  useEffect(() => {
    const first = setTimeout(() => void recompute(), 0);
    const onChanged = () => void recompute();
    window.addEventListener(QUEUE_CHANGED_EVENT, onChanged);
    return () => {
      clearTimeout(first);
      window.removeEventListener(QUEUE_CHANGED_EVENT, onChanged);
    };
  }, [recompute]);

  const running = local ? local.running : Boolean(activeTimeLogId);
  const runningSince = local ? local.startedAt : activeStartedAt;

  useEffect(() => {
    if (!running || !runningSince) return;

    const startMs = new Date(runningSince).getTime();

    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };

    tick();
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [running, runningSince]);

  const who = customerName ? `, ${customerName}` : "";

  async function saveOnPhone(kind: "timer_start" | "timer_stop") {
    await enqueueAction(
      { kind, visitId, at: new Date().toISOString() },
      `${kind === "timer_start" ? "Start timer" : "Stop timer"}${who}`
    );
  }

  // Anything already waiting on the phone goes first, so new taps queue
  // behind it to keep the order right.
  async function mustQueue(): Promise<boolean> {
    if (definitelyOffline()) return true;
    return (await pendingForCurrentUser()).some((item) => !item.failed);
  }

  function handleStart() {
    setError(null);
    startTransition(async () => {
      if (await mustQueue()) {
        await saveOnPhone("timer_start");
        return;
      }

      try {
        const result = await withNetworkTimeout(startVisitTimer(visitId));
        if (result.error) setError(result.error);
      } catch (caught) {
        if (isNetworkFailure(caught)) await saveOnPhone("timer_start");
        else setError("Couldn't start the timer. Try again.");
      }
    });
  }

  function handleStop() {
    setError(null);
    startTransition(async () => {
      if (!activeTimeLogId || (await mustQueue())) {
        await saveOnPhone("timer_stop");
        return;
      }

      try {
        const result = await withNetworkTimeout(stopVisitTimer(activeTimeLogId));
        if (result.error) setError(result.error);
      } catch (caught) {
        if (isNetworkFailure(caught)) await saveOnPhone("timer_stop");
        else setError("Couldn't stop the timer. Try again.");
      }
    });
  }

  // Total across every start/stop cycle on this visit, not just the
  // segment that's live right now -- stopping and restarting used to
  // visually reset the ticking display to 0:00 even though the
  // underlying total (loggedMinutes, summed from every finished segment
  // in my-day/page.tsx) was never actually lost. Adding it as the base
  // here just makes the display match what was already true.
  const extraSeconds = local?.extraSeconds ?? 0;
  const totalSecondsSoFar = loggedMinutes * 60 + extraSeconds + (running ? elapsedSeconds : 0);
  const loggedLabelMinutes = loggedMinutes + extraSeconds / 60;

  return (
    <div className="mt-2">
      {running ? (
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-[#eef4ee] px-3 py-2.5 text-sm font-bold tabular-nums text-[#174734]">
            ⏱ {formatElapsedClock(totalSecondsSoFar)}
          </span>
          <button
            type="button"
            onClick={handleStop}
            disabled={isPending}
            className="flex-1 rounded-xl border border-[#174734] px-4 py-2.5 text-sm font-bold transition hover:bg-[#f7f6f1] disabled:opacity-60"
          >
            Stop Timer
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleStart}
          disabled={isPending}
          className="w-full rounded-xl border border-[#174734] px-4 py-2.5 text-sm font-bold transition hover:bg-[#f7f6f1] disabled:opacity-60"
        >
          {isPending
            ? "Starting…"
            : `Start Job${loggedLabelMinutes > 0 ? ` (logged ${formatMinutes(loggedLabelMinutes)})` : ""}`}
        </button>
      )}

      {local && (
        <p className="mt-1 text-xs font-semibold text-[#9c7a20]">
          Saved on this phone. Sends when you have signal.
        </p>
      )}
      {error && <p className="mt-1 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}
