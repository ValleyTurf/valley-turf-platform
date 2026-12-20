"use client";

import { useEffect, useState } from "react";
import { VAPID_PUBLIC_KEY, isStandalone, syncPushSubscription, urlBase64ToUint8Array } from "@/lib/pushClient";

const PUBLIC_KEY = VAPID_PUBLIC_KEY;

type Status =
  | "checking"
  | "unsupported"
  | "needs-install"
  | "denied"
  | "off"
  | "on"
  | "busy";

// Per-device opt-in for the home-screen badge (Ryan + Brittanie,
// 2026-10-25). Lives on Account rather than a global Settings page --
// unlike referral sources, this is tied to the specific phone/browser
// it's enabled from, not a business-wide setting.
export default function NotificationsSection() {
  const [status, setStatus] = useState<Status>("checking");
  const [testMessage, setTestMessage] = useState<string | null>(null);

  // Every branch below only ever sets state from inside a .then()
  // callback, never synchronously in the effect body itself (even the
  // "unsupported"/"needs-install"/"denied" checks, which don't actually
  // need to wait on anything) -- same react-hooks rule
  // app/components/InstallPrompt.tsx works around by only calling
  // setState from inside its event listener callbacks, never directly
  // in the effect.
  useEffect(() => {
    let cancelled = false;

    Promise.resolve()
      .then((): Status | Promise<Status> => {
        if (
          !PUBLIC_KEY ||
          !("serviceWorker" in navigator) ||
          !("PushManager" in window)
        ) {
          return "unsupported";
        }

        if (!isStandalone()) {
          return "needs-install";
        }

        if (Notification.permission === "denied") {
          return "denied";
        }

        // "On" only once the server has this device too (re-sent here),
        // not just because the phone still holds a subscription.
        return syncPushSubscription()
          .then((ok): Status => (ok ? "on" : "off"))
          .catch((): Status => "off");
      })
      .then((nextStatus) => {
        if (!cancelled) setStatus(nextStatus);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleEnable() {
    if (!PUBLIC_KEY) return;

    setStatus("busy");

    try {
      const permission = await Notification.requestPermission();

      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(PUBLIC_KEY),
      });

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });

      setStatus(response.ok ? "on" : "off");
    } catch (error) {
      console.error("Enabling notifications failed:", error);
      setStatus("off");
    }
  }

  async function handleTest(sample: "basic" | "payment" = "basic") {
    setTestMessage("Sending...");
    try {
      await syncPushSubscription().catch(() => false);
      const response = await fetch(sample === "payment" ? "/api/push/test?sample=payment" : "/api/push/test", { method: "POST" });
      const result = (await response.json()) as {
        devices?: number;
        delivered?: number;
        error?: string | null;
      };
      if (result.error) {
        setTestMessage(`Couldn't send: ${result.error}`);
      } else if (!result.devices) {
        setTestMessage("The server has no devices for you. Tap Turn off, then Enable on this device again.");
      } else {
        setTestMessage(
          `Sent to ${result.delivered ?? 0} of ${result.devices} device${result.devices === 1 ? "" : "s"}. It should show up in a few seconds.`
        );
      }
    } catch {
      setTestMessage("Couldn't send the test.");
    }
  }

  async function handleDisable() {
    setStatus("busy");

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }

      setStatus("off");
    } catch (error) {
      console.error("Disabling notifications failed:", error);
      setStatus("off");
    }
  }

  if (status === "checking") return null;

  return (
    <section className="mt-6 rounded-2xl bg-white p-5 shadow">
      <h2 className="text-lg font-bold">Notifications</h2>

      <p className="mt-1 text-sm text-[#174734]/70">
        Get a notification on this device, and a red badge on its
        home-screen icon for unread customer messages. Choose which kinds
        you get below.
      </p>

      {status === "unsupported" && (
        <p className="mt-3 text-sm text-[#174734]/70">
          This browser doesn&apos;t support push notifications yet.
        </p>
      )}

      {status === "needs-install" && (
        <p className="mt-3 text-sm text-[#174734]/70">
          Add this app to your home screen first (Share → Add to Home
          Screen on iPhone, or the Install banner on Android), then open
          it from the home screen icon to turn this on.
        </p>
      )}

      {status === "denied" && (
        <p className="mt-3 text-sm text-[#174734]/70">
          Notifications are blocked for this app in your phone&apos;s
          Settings. Turn them back on there, then reload this page.
        </p>
      )}

      {status === "off" && (
        <button
          type="button"
          onClick={handleEnable}
          className="mt-3 rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#123a29]"
        >
          Enable on this device
        </button>
      )}

      {status === "on" && (
        <div className="mt-3 flex items-center gap-3">
          <span className="text-sm font-bold text-[#174734]">
            Enabled on this device
          </span>

          <button
            type="button"
            onClick={handleDisable}
            className="rounded-xl border border-[#174734]/20 px-3 py-1.5 text-sm font-bold text-[#174734] transition hover:bg-[#f5f4ef]"
          >
            Turn off
          </button>
          <button
            type="button"
            onClick={() => handleTest("basic")}
            className="rounded-xl border border-[#174734]/20 px-3 py-1.5 text-sm font-bold text-[#174734] transition hover:bg-[#f5f4ef]"
          >
            Send me a test
          </button>
          <button
            type="button"
            onClick={() => handleTest("payment")}
            className="rounded-xl border border-[#174734]/20 px-3 py-1.5 text-sm font-bold text-[#174734] transition hover:bg-[#f5f4ef]"
          >
            Sample payment alert
          </button>
        </div>
      )}

      {testMessage && <p className="mt-2 text-sm text-[#174734]/80">{testMessage}</p>}

      {status === "busy" && (
        <p className="mt-3 text-sm text-[#174734]/70">Working…</p>
      )}
    </section>
  );
}
