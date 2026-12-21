"use client";

// Counts a website page view in the CRM's own table (Reports > Website &
// Speed). A random visitor id is kept for 30 days so repeat visits count
// once; nothing personal is stored.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const VISITOR_KEY = "vtr_vid";
const SESSION_KEY = "vtr_sid";

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function visitorId(): string | null {
  try {
    const raw = localStorage.getItem(VISITOR_KEY);
    if (raw) {
      const [id, ts] = raw.split(".");
      if (id && Date.now() - Number(ts) < 30 * 24 * 3600 * 1000) return id;
    }
    const id = randomId();
    localStorage.setItem(VISITOR_KEY, `${id}.${Date.now()}`);
    return id;
  } catch {
    return null;
  }
}

function sessionId(): string | null {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = randomId();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export default function SitePageviewBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    // The site is served from /site/* internally; report the address the
    // visitor actually sees.
    const path = window.location.pathname || pathname || "/";
    const params = new URLSearchParams(window.location.search);
    const body = JSON.stringify({
      path,
      referrer: document.referrer || null,
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
      visitorId: visitorId(),
      sessionId: sessionId(),
    });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/metrics/pageview", new Blob([body], { type: "application/json" }));
      } else {
        void fetch("/api/metrics/pageview", { method: "POST", body, keepalive: true });
      }
    } catch {
      // Visit counting is best effort.
    }
  }, [pathname]);

  return null;
}
