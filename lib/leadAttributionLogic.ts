// Pure: where a website visitor came from, from the page URL they landed on
// and the site that sent them. Recorded by the site
// (app/components/AttributionCapture.tsx), saved on the lead
// (app/request-quote/actions.ts), and turned into a Marketing Return
// channel here.

export type Attribution = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  // Google Ads / Facebook ad click ids.
  gclid: string | null;
  fbclid: string | null;
  referrerHost: string | null;
  landingPath: string | null;
  firstSeenAt: string | null;
};

const MAX_LEN = 200;

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, MAX_LEN);
  return trimmed || null;
}

export function parseAttribution(landingUrl: string, referrer: string, ownHosts: string[], now: Date): Attribution {
  let url: URL | null = null;
  try {
    url = new URL(landingUrl);
  } catch {
    url = null;
  }

  let referrerHost: string | null = null;
  try {
    const host = referrer ? new URL(referrer).hostname.toLowerCase() : "";
    referrerHost = host && !ownHosts.some((own) => host === own || host.endsWith(`.${own}`)) ? host : null;
  } catch {
    referrerHost = null;
  }

  const param = (name: string) => clean(url?.searchParams.get(name) ?? null);

  return {
    utmSource: param("utm_source"),
    utmMedium: param("utm_medium"),
    utmCampaign: param("utm_campaign"),
    utmTerm: param("utm_term"),
    utmContent: param("utm_content"),
    gclid: param("gclid") ?? param("gbraid") ?? param("wbraid"),
    fbclid: param("fbclid"),
    referrerHost,
    landingPath: clean(url ? url.pathname : null),
    firstSeenAt: now.toISOString(),
  };
}

// A landing worth remembering over an earlier one: an ad click, a tagged
// campaign link, or another site linking to us. Typing the address or
// clicking around our own site isn't.
export function hasSignal(attribution: Attribution): boolean {
  return Boolean(attribution.utmSource || attribution.gclid || attribution.fbclid || attribution.referrerHost);
}

// Anything that arrives from the browser is cleaned before saving.
export function sanitizeAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const attribution: Attribution = {
    utmSource: clean(r.utmSource),
    utmMedium: clean(r.utmMedium),
    utmCampaign: clean(r.utmCampaign),
    utmTerm: clean(r.utmTerm),
    utmContent: clean(r.utmContent),
    gclid: clean(r.gclid),
    fbclid: clean(r.fbclid),
    referrerHost: clean(r.referrerHost),
    landingPath: clean(r.landingPath),
    firstSeenAt: clean(r.firstSeenAt),
  };
  return Object.values(attribution).some(Boolean) ? attribution : null;
}

// The referral_sources value this points to, or null when it can't tell.
export function channelFromAttribution(attribution: Attribution | null): string | null {
  if (!attribution) return null;

  const source = (attribution.utmSource ?? "").toLowerCase();
  const host = (attribution.referrerHost ?? "").toLowerCase();

  if (attribution.gclid || source.includes("google") || /(^|\.)google\./.test(host)) return "google";
  if (source.includes("instagram") || source === "ig" || host.includes("instagram.com")) return "instagram";
  if (attribution.fbclid || source.includes("facebook") || source === "fb" || host.includes("facebook.com") || host === "fb.me") {
    return "facebook";
  }
  if (source.includes("nextdoor") || host.includes("nextdoor.com")) return "nextdoor";
  if (source.includes("tiktok") || host.includes("tiktok.com")) return "tiktok";

  return null;
}

// "Google Ads, campaign spring-promo" / "Facebook" / "Link from yelp.com".
export function describeAttribution(attribution: Attribution | null): string | null {
  if (!attribution) return null;

  const paid =
    Boolean(attribution.gclid) || /cpc|ppc|paid|ads?$/i.test(attribution.utmMedium ?? "");
  const channel = channelFromAttribution(attribution);
  const names: Record<string, string> = { google: "Google", facebook: "Facebook", instagram: "Instagram", nextdoor: "Nextdoor", tiktok: "TikTok" };

  let text: string;
  if (channel) text = `${names[channel]}${paid ? " Ads" : ""}`;
  else if (attribution.utmSource) text = attribution.utmSource;
  else if (attribution.referrerHost) text = `Link from ${attribution.referrerHost}`;
  else text = "Came straight to the site";

  if (attribution.utmCampaign) text += `, campaign ${attribution.utmCampaign}`;
  if (attribution.landingPath && attribution.landingPath !== "/") text += ` (landed on ${attribution.landingPath})`;

  return text;
}
