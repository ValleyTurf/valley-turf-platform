"use client";

// Sends real page-speed numbers (Core Web Vitals) from this browser to
// /api/metrics/vitals, batched and sent when the page is hidden, for
// Reports > Website & Speed. Used in the CRM layout and the website.
import { useCallback, useEffect, useRef } from "react";
import { useReportWebVitals } from "next/web-vitals";
import type { TapDetail } from "@/lib/metricsLogic";

type Item = {
  name: string;
  value: number;
  path: string;
  navigationType?: string;
  id?: string;
  tap?: TapDetail;
};

type Metric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];
type TapEntry = PerformanceEntry & { processingStart: number; processingEnd: number; target?: Node | null };

// "Mark Complete", "Customer" and so on, from whatever was tapped.
function describeTarget(node: Node | null | undefined): string | null {
  const element = node instanceof Element ? node : node?.parentElement;
  const control = element?.closest("button, a, summary, label, input, select, textarea") ?? element;
  if (!control) return null;
  const field = control.getAttribute("placeholder") || control.getAttribute("name");
  const isField = /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName);
  const text = control.getAttribute("aria-label") || (isField ? field : control.textContent);
  return `${control.tagName.toLowerCase()}: ${(text || "").replace(/\s+/g, " ").trim().slice(0, 40)}`;
}

function tapDetail(metric: Metric, leftAt: number[]): TapDetail | null {
  const entries = metric.entries as TapEntry[];
  if (entries.length === 0) return null;
  const start = Math.min(...entries.map((e) => e.startTime));
  const began = Math.min(...entries.map((e) => e.processingStart));
  const ended = Math.max(...entries.map((e) => e.processingEnd));
  const painted = start + metric.value;
  return {
    what: describeTarget(entries.find((e) => e.target)?.target),
    wait: Math.round(began - start),
    work: Math.round(ended - began),
    paint: Math.max(0, Math.round(painted - ended)),
    left: leftAt.some((t) => t >= start - 50 && t <= painted + 50),
  };
}

export default function WebVitalsReporter({ app }: { app: "crm" | "site" }) {
  const queue = useRef<Item[]>([]);
  // When the person left the page: another app, a tab, the camera, a
  // pop-up. A tap that did that isn't a slow page.
  const leftAt = useRef<number[]>([]);

  const flush = useCallback(() => {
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
  }, [app]);

  // Must stay the same function between renders: useReportWebVitals starts
  // over with each new one, and every earlier copy keeps reporting. That
  // counted a slow tap again after each save (2026-12-25).
  const report = useCallback(
    (metric: Metric) => {
      queue.current.push({
        name: metric.name,
        value: metric.value,
        // The address the visitor sees (the website is served from /site/*
        // internally).
        path: window.location.pathname || "/",
        navigationType: metric.navigationType,
        id: metric.id,
        tap: metric.name === "INP" ? tapDetail(metric, leftAt.current) ?? undefined : undefined,
      });
      if (queue.current.length >= 10) flush();
    },
    [flush]
  );
  useReportWebVitals(report);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onLeave = () => {
      leftAt.current = [...leftAt.current.slice(-49), performance.now()];
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onLeave();
    };
    // First, so a reading made as the page hides already knows.
    document.addEventListener("visibilitychange", onVisibility, true);
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility, true);
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
    };
  }, [flush]);

  return null;
}
