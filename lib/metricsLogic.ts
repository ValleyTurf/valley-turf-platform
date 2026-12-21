// Pure helpers for website visit and page speed tracking (no server
// imports, so the browser reporters and the API routes share them).

export const VITAL_METRICS = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;
export type VitalMetric = (typeof VITAL_METRICS)[number];

// Google's Core Web Vitals thresholds (good up to the first number,
// poor above the second). LCP/INP/FCP/TTFB in ms, CLS unitless.
export const VITAL_THRESHOLDS: Record<VitalMetric, [number, number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
};

export const VITAL_LABEL: Record<VitalMetric, string> = {
  LCP: "Page shows (LCP)",
  INP: "Tap response (INP)",
  CLS: "Layout jumps (CLS)",
  FCP: "First paint (FCP)",
  TTFB: "Server reply (TTFB)",
};

export type Rating = "good" | "needs-improvement" | "poor";

export function rateVital(metric: VitalMetric, value: number): Rating {
  const [good, poor] = VITAL_THRESHOLDS[metric];
  if (value <= good) return "good";
  if (value <= poor) return "needs-improvement";
  return "poor";
}

export function isVitalMetric(value: unknown): value is VitalMetric {
  return typeof value === "string" && (VITAL_METRICS as readonly string[]).includes(value);
}

// Groups pages that differ only by an id: /customers/Z2lk...== and
// /customers/123 both become /customers/:id. Query strings dropped.
export function normalizePath(raw: string): string {
  const path = (raw || "/").split("?")[0].split("#")[0].slice(0, 300) || "/";
  const parts = path.split("/").map((part) => {
    if (!part) return part;
    const decoded = (() => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    })();
    if (/^\d+$/.test(decoded)) return ":id";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decoded)) return ":id";
    if (/^(native-|gid:\/\/)/i.test(decoded)) return ":id";
    if (decoded.length >= 20 && /^[A-Za-z0-9+/=_-]+$/.test(decoded) && /\d/.test(decoded)) return ":id";
    return part;
  });
  const joined = parts.join("/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
}

export function deviceFromUserAgent(ua: string | null | undefined): "mobile" | "tablet" | "desktop" {
  const s = (ua ?? "").toLowerCase();
  if (/ipad|tablet|kindle|silk|(android(?!.*mobile))/.test(s)) return "tablet";
  if (/mobi|iphone|ipod|android/.test(s)) return "mobile";
  return "desktop";
}

// 75th percentile, the number Google grades pages on.
export function p75(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(sorted.length * 0.75) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, index))];
}

export function formatVital(metric: VitalMetric, value: number | null): string {
  if (value == null) return "-";
  if (metric === "CLS") return value.toFixed(2);
  if (value >= 1000) return `${(value / 1000).toFixed(1)}s`;
  return `${Math.round(value)}ms`;
}

export function referrerHost(referrer: string | null | undefined, ownHosts: string[]): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (ownHosts.some((own) => host === own.replace(/^www\./, ""))) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export function clip(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}
