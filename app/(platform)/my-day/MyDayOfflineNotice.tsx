"use client";

// With no signal, My Day opens from the copy the phone saved the last time
// it loaded (public/sw.js). This says so, and how old that copy is.
//
// It also makes sure that copy exists. The service worker only saves My
// Day on a full page load, but opening it from the menu is an in-app
// navigation that never reaches that code, and the very first load after
// an app update still runs the old service worker. So while there is
// signal, this saves a fresh copy in the background when the saved one is
// missing or more than 30 minutes old (Ryan, 2026-12-07: "Open My Day
// (saved copy)" did nothing in airplane mode).
import { useEffect, useState } from "react";

import { savePageCopy as saveMyDayCopy } from "@/lib/offlinePageCopy";

function formatLoadedAt(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default function MyDayOfflineNotice({ loadedAt }: { loadedAt: string }) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    update();
    // A moment after the page settles, so it never competes with it.
    // Today's copy always, plus whichever other day is open, so a day
    // looked at with signal (tomorrow's stops, say) also opens without it.
    const save = setTimeout(() => {
      const date = new URLSearchParams(window.location.search).get("date");
      const paths = ["/my-day", ...(date ? [`/my-day?date=${encodeURIComponent(date)}`] : [])];

      (async () => {
        for (const path of paths) await saveMyDayCopy(path);
      })().catch(() => {
        // No cache support or the save failed; the page still works.
      });
    }, 3000);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      clearTimeout(save);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-bold">No signal: showing My Day as of {formatLoadedAt(loadedAt)}.</p>
      <p className="mt-0.5">
        You can still start and stop timers, mark visits complete, add notes and photos, and log
        job costs. They are saved on this phone and sent when you have signal.
      </p>
    </div>
  );
}
