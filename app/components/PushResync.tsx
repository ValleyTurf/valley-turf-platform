"use client";

// Ryan, 2026-12-13: stopped getting pushes while Brittanie still did.
// A device's subscription can drop off the server without the phone
// knowing (the push service retires it, the home-screen app is re-added,
// someone else signed in on the phone), and the Account page would still
// say "Enabled". Each time the app opens, re-send this device's
// subscription (or make a new one if permission is granted but the
// subscription is gone) so the server always has it under whoever is
// signed in. Never prompts.
import { useEffect } from "react";
import { syncPushSubscription } from "@/lib/pushClient";

export default function PushResync({ userId }: { userId: string }) {
  useEffect(() => {
    const key = `vtr-push-synced-${userId}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      // sessionStorage unavailable: just sync.
    }

    const timer = setTimeout(() => {
      syncPushSubscription()
        .then((ok) => {
          if (!ok) return;
          try {
            sessionStorage.setItem(key, "1");
          } catch {
            // ignore
          }
        })
        .catch((error) => console.error("Push re-sync failed:", error));
    }, 2000);

    return () => clearTimeout(timer);
  }, [userId]);

  return null;
}
