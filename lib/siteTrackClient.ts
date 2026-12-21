// Browser-side helpers for website stats (no server imports). Shared by
// the page-view beacon and the quote form. Random ids only, nothing
// personal; everything is best effort and never throws.

const VISITOR_KEY = "vtr_vid";
const SESSION_KEY = "vtr_sid";

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function newViewId(): string {
  return randomId() + Math.random().toString(36).slice(2, 6);
}

export function visitorId(): string | null {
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

export function sessionId(): string | null {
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

export function beacon(url: string, payload: unknown): void {
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    } else {
      void fetch(url, { method: "POST", body, keepalive: true });
    }
  } catch {
    // best effort
  }
}

export type SiteEvent =
  | "quote_form_start"
  | "quote_form_submit"
  | "quote_form_abandon"
  | "call_click"
  | "text_click"
  | "quote_cta_click";

export function trackSiteEvent(event: SiteEvent, detail?: string | null): void {
  beacon("/api/metrics/event", {
    kind: "event",
    event,
    path: typeof window !== "undefined" ? window.location.pathname : null,
    detail: detail ?? null,
    visitorId: visitorId(),
    sessionId: sessionId(),
  });
}
