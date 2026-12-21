"use client";

// Live-ticking Clock In / Clock Out control — the only client island on
// an otherwise fully server-rendered page, same pattern as my-day's
// VisitTimer.tsx.
//
// With no signal, a clock in/out is saved on the phone
// (lib/offlineQueue.ts) and sent later with the time it was tapped; until
// then it is applied on top of what the server last said. The page itself
// is saved on the phone too, so it opens without signal (public/sw.js).
import { useCallback, useEffect, useState, useTransition } from "react";
import { clockIn, clockOut } from "./actions";
import {
  QUEUE_CHANGED_EVENT,
  enqueueAction,
  pendingClockActions,
  pendingForCurrentUser,
} from "@/lib/offlineQueue";
import { definitelyOffline, isNetworkFailure, withNetworkTimeout } from "@/lib/offlineCall";
import { savePageCopy } from "@/lib/offlinePageCopy";

function formatElapsed(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

type LocalShift = { clockedIn: boolean; since: string | null };

export default function ShiftClock({
  activeShiftId,
  activeClockedInAt,
}: {
  activeShiftId: string | null;
  activeClockedInAt: string | null;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [local, setLocal] = useState<LocalShift | null>(null);
  const [offline, setOffline] = useState(false);

  const recompute = useCallback(async () => {
    const pending = await pendingClockActions();

    if (pending.length === 0) {
      setLocal(null);
      return;
    }

    const state: LocalShift = { clockedIn: Boolean(activeShiftId), since: activeClockedInAt };

    for (const item of pending) {
      if (item.action.kind === "clock_in" && !state.clockedIn) {
        state.clockedIn = true;
        state.since = item.action.at;
      } else if (item.action.kind === "clock_out" && state.clockedIn) {
        state.clockedIn = false;
        state.since = null;
      }
    }

    setLocal(state);
  }, [activeShiftId, activeClockedInAt]);

  useEffect(() => {
    const first = setTimeout(() => {
      void recompute();
      setOffline(definitelyOffline());
      savePageCopy("/timeclock").catch(() => {
        // No cache support; the page still works.
      });
    }, 0);
    const onChanged = () => void recompute();
    const onNetwork = () => setOffline(definitelyOffline());

    window.addEventListener(QUEUE_CHANGED_EVENT, onChanged);
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);

    return () => {
      clearTimeout(first);
      window.removeEventListener(QUEUE_CHANGED_EVENT, onChanged);
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
    };
  }, [recompute]);

  const clockedIn = local ? local.clockedIn : Boolean(activeShiftId);
  const since = local ? local.since : activeClockedInAt;

  useEffect(() => {
    if (!clockedIn || !since) return;

    const startMs = new Date(since).getTime();

    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };

    tick();
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [clockedIn, since]);

  async function saveOnPhone(kind: "clock_in" | "clock_out") {
    await enqueueAction({ kind, at: new Date().toISOString() }, kind === "clock_in" ? "Clock in" : "Clock out");
  }

  async function mustQueue(): Promise<boolean> {
    if (definitelyOffline()) return true;
    return (await pendingForCurrentUser()).some((item) => !item.failed);
  }

  function handleClockIn() {
    setError(null);
    startTransition(async () => {
      if (await mustQueue()) {
        await saveOnPhone("clock_in");
        return;
      }

      try {
        const result = await withNetworkTimeout(clockIn());
        if (result.error) setError(result.error);
      } catch (caught) {
        if (isNetworkFailure(caught)) await saveOnPhone("clock_in");
        else setError("Couldn't clock in. Try again.");
      }
    });
  }

  function handleClockOut() {
    setError(null);
    startTransition(async () => {
      if (!activeShiftId || (await mustQueue())) {
        await saveOnPhone("clock_out");
        return;
      }

      try {
        const result = await withNetworkTimeout(clockOut(activeShiftId));
        if (result.error) setError(result.error);
      } catch (caught) {
        if (isNetworkFailure(caught)) await saveOnPhone("clock_out");
        else setError("Couldn't clock out. Try again.");
      }
    });
  }

  return (
    <div>
      {clockedIn ? (
        <div className="rounded-2xl bg-white p-6 text-center shadow">
          <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
            Clocked in
          </p>
          <p className="mt-2 text-4xl font-bold tabular-nums">
            {formatElapsed(elapsedSeconds)}
          </p>
          <button
            type="button"
            onClick={handleClockOut}
            disabled={isPending}
            className="mt-5 w-full rounded-xl bg-[#174734] px-4 py-3.5 text-base font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
          >
            {isPending ? "Clocking out…" : "Clock Out"}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-white p-6 text-center shadow">
          <p className="text-xs font-bold uppercase tracking-wide text-[#6b705c]">
            Not clocked in
          </p>
          <button
            type="button"
            onClick={handleClockIn}
            disabled={isPending}
            className="mt-4 w-full rounded-xl bg-[#174734] px-4 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#1f5a42] disabled:opacity-60"
          >
            {isPending ? "Clocking in…" : "Clock In"}
          </button>
        </div>
      )}

      {local && (
        <p className="mt-2 text-center text-xs font-semibold text-[#9c7a20]">
          Saved on this phone with the time you tapped. Sends when you have signal.
        </p>
      )}

      {offline && !local && (
        <p className="mt-2 text-center text-xs font-semibold text-[#9c7a20]">
          No signal. Clocking in or out still works and is saved on this phone.
        </p>
      )}

      {error && (
        <p className="mt-2 text-center text-xs font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
