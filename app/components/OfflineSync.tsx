"use client";

// Sends My Day changes that were saved on the phone while it had no signal
// (lib/offlineQueue.ts), oldest first, as soon as there is signal again,
// and shows a small status bar while anything is waiting. Mounted once in
// the platform layout so it keeps working whichever page is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  QUEUE_CHANGED_EVENT,
  listQueue,
  removeQueueItem,
  setOfflineUserId,
  updateQueueItem,
  type QueueItem,
} from "@/lib/offlineQueue";
import { definitelyOffline, isNetworkFailure, isNetworkMessage, NoSignalError, withNetworkTimeout } from "@/lib/offlineCall";
import { uploadVisitPhotosFromBrowser } from "@/lib/uploadVisitPhotosClient";
import {
  addVisitNoteFromPhone,
  completeVisitFromPhone,
  saveVisitJobCostQuickEntry,
  startVisitTimerFromPhone,
  stopVisitTimerFromPhone,
} from "@/app/(platform)/my-day/actions";
import { clockInFromPhone, clockOutFromPhone } from "@/app/(platform)/timeclock/actions";

// A server error (not a signal problem) is retried this many times before
// the item is set aside for a person to look at.
const MAX_ATTEMPTS = 3;
const RETRY_EVERY_MS = 20_000;

async function sendItem(item: QueueItem): Promise<{ error: string | null }> {
  const action = item.action;

  switch (action.kind) {
    case "timer_start":
      return withNetworkTimeout(startVisitTimerFromPhone(action.visitId, action.at));
    case "timer_stop":
      return withNetworkTimeout(stopVisitTimerFromPhone(action.visitId, action.at));
    case "clock_in":
      return withNetworkTimeout(clockInFromPhone(action.at));
    case "clock_out":
      return withNetworkTimeout(clockOutFromPhone(action.at));
    case "complete":
      return withNetworkTimeout(completeVisitFromPhone(action.visitId, action.at));
    case "job_cost": {
      const formData = new FormData();
      for (const [key, value] of action.fields) formData.append(key, value);
      return withNetworkTimeout(saveVisitJobCostQuickEntry(action.visitId, formData));
    }
    case "note": {
      let paths = action.uploadedPaths;

      if (!paths && action.photos.length > 0) {
        const files = action.photos.map(
          (photo) => new File([photo.blob], photo.name, { type: photo.type || "image/jpeg" })
        );
        const upload = await withNetworkTimeout(uploadVisitPhotosFromBrowser(action.visitId, files), 120_000);

        if (upload.error) {
          if (definitelyOffline() || isNetworkMessage(upload.error)) throw new NoSignalError();
          if (upload.paths.length === 0) return { error: `Photo upload failed: ${upload.error}` };
        }

        paths = upload.paths;
        // Remember the uploaded photos so a retry does not upload them again.
        await updateQueueItem({ ...item, action: { ...action, uploadedPaths: paths, photos: [] } });
      }

      return withNetworkTimeout(addVisitNoteFromPhone(action.visitId, action.clientId, action.note, paths ?? []));
    }
  }
}

export default function OfflineSync({ userId }: { userId: string | null }) {
  const router = useRouter();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const runningRef = useRef(false);

  useEffect(() => {
    setOfflineUserId(userId);
  }, [userId]);

  const refreshList = useCallback(async () => {
    const all = await listQueue();
    setItems(all.filter((item) => item.userId === userId));
  }, [userId]);

  const syncNow = useCallback(async () => {
    if (runningRef.current || definitelyOffline()) return;

    runningRef.current = true;
    let sentAny = false;

    try {
      const queue = (await listQueue()).filter((item) => item.userId === userId && !item.failed);
      if (queue.length === 0) return;

      setSyncing(true);

      for (const item of queue) {
        // Re-read in case a photo upload above already updated this item.
        const fresh = (await listQueue()).find((candidate) => candidate.id === item.id) ?? item;

        try {
          const result = await sendItem(fresh);

          if (result.error) {
            const attempts = fresh.attempts + 1;
            await updateQueueItem({
              ...fresh,
              attempts,
              lastError: result.error,
              failed: attempts >= MAX_ATTEMPTS,
            });
            continue;
          }

          if (fresh.id !== undefined) await removeQueueItem(fresh.id);
          sentAny = true;
        } catch (error) {
          // No signal after all: stop here and try again later, keeping order.
          if (isNetworkFailure(error)) break;

          const attempts = fresh.attempts + 1;
          await updateQueueItem({
            ...fresh,
            attempts,
            lastError: error instanceof Error ? error.message : "Something went wrong.",
            failed: attempts >= MAX_ATTEMPTS,
          });
        }
      }
    } finally {
      runningRef.current = false;
      setSyncing(false);
      await refreshList();
      if (sentAny) router.refresh();
    }
  }, [refreshList, router, userId]);

  useEffect(() => {
    const updateOnline = () => setOnline(!definitelyOffline());
    const onOnline = () => {
      updateOnline();
      void syncNow();
    };
    const onChanged = () => {
      void refreshList();
      void syncNow();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncNow();
    };

    const first = setTimeout(() => {
      updateOnline();
      void refreshList();
      void syncNow();
    }, 0);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", updateOnline);
    window.addEventListener(QUEUE_CHANGED_EVENT, onChanged);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => void syncNow(), RETRY_EVERY_MS);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", updateOnline);
      window.removeEventListener(QUEUE_CHANGED_EVENT, onChanged);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
      clearTimeout(first);
    };
  }, [refreshList, syncNow]);

  async function retry(item: QueueItem) {
    await updateQueueItem({ ...item, failed: false, attempts: 0, lastError: null });
    void syncNow();
  }

  async function discard(item: QueueItem) {
    if (!window.confirm(`Throw away "${item.label}"? It will not be saved.`)) return;
    if (item.id !== undefined) await removeQueueItem(item.id);
  }

  const waiting = items.filter((item) => !item.failed);
  const failed = items.filter((item) => item.failed);

  if (online && waiting.length === 0 && failed.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex justify-center px-3">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-[#174734] px-4 py-3 text-sm text-white shadow-lg">
        {!online ? (
          <p className="font-semibold">
            No signal.{" "}
            {waiting.length > 0
              ? `${waiting.length} change${waiting.length === 1 ? "" : "s"} saved on this phone. They send on their own when you have signal.`
              : "Anything you do on My Day is saved on this phone and sent when you have signal."}
          </p>
        ) : waiting.length > 0 ? (
          <p className="font-semibold">
            {syncing ? "Sending" : "Waiting to send"} {waiting.length} saved change{waiting.length === 1 ? "" : "s"}...
          </p>
        ) : null}

        {failed.map((item) => (
          <div key={item.id} className="mt-2 rounded-xl bg-white/10 p-2">
            <p className="font-semibold">Couldn&apos;t save: {item.label}</p>
            {item.lastError && <p className="text-xs text-white/80">{item.lastError}</p>}
            <div className="mt-1.5 flex gap-2">
              <button
                type="button"
                onClick={() => void retry(item)}
                className="rounded-lg bg-white px-3 py-1 text-xs font-bold text-[#174734]"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => void discard(item)}
                className="rounded-lg border border-white/50 px-3 py-1 text-xs font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
