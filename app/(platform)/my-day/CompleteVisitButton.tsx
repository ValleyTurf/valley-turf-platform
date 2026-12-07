"use client";

// Mark Complete on My Day. With no signal the completion is saved on the
// phone (lib/offlineQueue.ts) and sent later with the time it was tapped.
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeVisitFromPhone } from "./actions";
import {
  QUEUE_CHANGED_EVENT,
  enqueueAction,
  pendingForCurrentUser,
  pendingForVisit,
} from "@/lib/offlineQueue";
import { definitelyOffline, isNetworkFailure, withNetworkTimeout } from "@/lib/offlineCall";

export default function CompleteVisitButton({
  visitId,
  customerName,
}: {
  visitId: string;
  customerName: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [savedOnPhone, setSavedOnPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    const pending = await pendingForVisit(visitId);
    setSavedOnPhone(pending.some((item) => item.action.kind === "complete"));
  }, [visitId]);

  useEffect(() => {
    const first = setTimeout(() => void check(), 0);
    const onChanged = () => void check();
    window.addEventListener(QUEUE_CHANGED_EVENT, onChanged);
    return () => {
      clearTimeout(first);
      window.removeEventListener(QUEUE_CHANGED_EVENT, onChanged);
    };
  }, [check]);

  async function saveOnPhone() {
    await enqueueAction(
      { kind: "complete", visitId, at: new Date().toISOString() },
      `Mark complete${customerName ? `, ${customerName}` : ""}`
    );
    setSavedOnPhone(true);
  }

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const waiting = (await pendingForCurrentUser()).some((item) => !item.failed);

      if (definitelyOffline() || waiting) {
        await saveOnPhone();
        return;
      }

      try {
        const result = await withNetworkTimeout(completeVisitFromPhone(visitId, new Date().toISOString()));

        if (result.error) {
          setError(result.error);
          return;
        }

        router.refresh();
      } catch (caught) {
        if (isNetworkFailure(caught)) await saveOnPhone();
        else setError("Couldn't mark this complete. Try again.");
      }
    });
  }

  if (savedOnPhone) {
    return (
      <p className="mt-2 rounded-xl bg-[#eef4ee] px-4 py-2.5 text-center text-sm font-bold text-[#174734]">
        ✓ Marked complete. Saved on this phone, sends when you have signal.
      </p>
    );
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="w-full rounded-xl bg-[#d4af37] px-4 py-2.5 text-center text-sm font-bold text-[#174734] transition hover:bg-[#c49f2f] disabled:opacity-60"
      >
        {isPending ? "Saving..." : "Mark Complete"}
      </button>
      {error && <p className="mt-1 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}
