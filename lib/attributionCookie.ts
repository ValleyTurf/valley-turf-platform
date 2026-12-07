// Browser-only: the visitor's remembered "where they came from"
// (lib/leadAttributionLogic.ts), in a cookie shared by
// valleyturfrevival.com and its subdomains so it survives the hop to the
// quote form. 90 days.
import { hasSignal, parseAttribution, sanitizeAttribution, type Attribution } from "@/lib/leadAttributionLogic";

const COOKIE = "vtr_attr";
const MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const OWN_HOSTS = ["valleyturfrevival.com", "go.valleyturfrevival.com", "localhost"];

export function readAttributionCookie(): Attribution | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${COOKIE}=`));
  if (!match) return null;
  try {
    return sanitizeAttribution(JSON.parse(decodeURIComponent(match.slice(COOKIE.length + 1))));
  } catch {
    return null;
  }
}

// Remembers this visit if it says something (an ad click, a campaign link,
// another site linking here), or if nothing is remembered yet.
export function captureAttribution(): void {
  if (typeof window === "undefined") return;

  const current = parseAttribution(window.location.href, document.referrer, OWN_HOSTS, new Date());
  const existing = readAttributionCookie();

  if (existing && !hasSignal(current)) return;

  const host = window.location.hostname;
  const domain = host.endsWith("valleyturfrevival.com") ? "; domain=.valleyturfrevival.com" : "";
  const secure = window.location.protocol === "https:" ? "; secure" : "";

  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(current))}; max-age=${MAX_AGE_SECONDS}; path=/; samesite=lax${domain}${secure}`;
}
