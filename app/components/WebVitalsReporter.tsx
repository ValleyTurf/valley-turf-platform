"use client";

// Sends real page-speed numbers (Core Web Vitals) from this browser to
// /api/metrics/vitals, batched and sent when the page is hidden, for
// Reports > Website & Speed. Used in the CRM layout and the website.
import { useEffect, useRef } from "react";
import { useReportWebVitals } from "next/web-vitals";

type Item = { name: string; value: number; path: string; navigationType?: string };

export default function WebVitalsReporter({ app }: { app: "crm" | "site" }) {
  const queue = useRef<Item[]>([]);

  useReportWebVitals((metric) => {
    queue.current.push({
      name: metric.name,
      value: metric.value,
      // The address the visitor sees (the website is served from /site/*
      // internally).
      path: window.location.pathname || "/",
      navigationType: metric.navigationType,
    });
    if (queue.current.length >= 10) flush();
  });

  function flush() {
    if (queue.current.length === 0) return;
    const items = queue.current.splice(0, 12);
    const body = JSON.stringify({ app, items });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/metrics/vitals", new Blob([body], { type: "application/json" }));
      } else {
        void fetch("/api/metrics/vitals", { method: "POST", body, keepalive: true });
      }
    } catch {
      // Speed tracking is best effort.
    }
  }

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
    };
    // flush only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
