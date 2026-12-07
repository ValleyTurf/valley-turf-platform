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

const PAGES_CACHE = "vtr-pages-v1";
const REFRESH_AFTER_MS = 30 * 60 * 1000;

// path is "/my-day" (today) or "/my-day?date=YYYY-MM-DD" (another day).
async function saveMyDayCopy(path: string): Promise<void> {
  if (!("caches" in window) || navigator.onLine === false) return;

  const cache = await caches.open(PAGES_CACHE);
  const existing = await cache.match(path);
  const savedAt = existing?.headers.get("x-vtr-saved-at");

  if (savedAt && Date.now() - Number(savedAt) < REFRESH_AFTER_MS) return;

  const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  const type = response.headers.get("content-type") ?? "";

  if (!response.ok || response.redirected || !type.includes("text/html")) return;

  const body = await response.blob();
  const headers = new Headers(response.headers);
  headers.set("x-vtr-saved-at", String(Date.now()));

  await cache.put(path, new Response(body, { status: 200, headers }));
}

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
