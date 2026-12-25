"use client";

import { useEffect } from "react";

// Registers public/sw.js once the app shell has mounted. The app icon
// badge lives in UnreadBadge.tsx.
//
// Deliberately a tiny, standalone client component with zero imports
// beyond React: nothing that renders on every signed-in page may pull in
// lib/supabase-server.ts, directly or transitively, or its createClient()
// call ships into the browser bundle and crashes hydration app-wide (see
// lib/permissionRules.ts for the outage this already caused once).
//
// Renders nothing. A failed registration (unsupported browser, sw.js
// blocked by an extension) is logged and never breaks the page.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js")
      .catch((error) => {
        console.error("Service worker registration failed:", error);
      });
  }, []);

  return null;
}
