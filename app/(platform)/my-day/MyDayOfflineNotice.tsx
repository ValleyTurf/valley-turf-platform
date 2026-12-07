"use client";

// With no signal, My Day opens from the copy the phone saved the last time
// it loaded (public/sw.js). This says so, and how old that copy is.
import { useEffect, useState } from "react";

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
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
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
