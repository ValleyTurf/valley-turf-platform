// Tells automated visitors (link checkers, crawlers, scripts) from people,
// by the browser name they send. Used so short-link clicks (/r/...)
// only count real people (Ryan, 2026-12-20: review links showed clicks
// from Seoul, Berlin, Singapore... all scanners).
//
// Some scanners pretend to be a normal browser, so this catches most,
// not all.
const BOT_PATTERN =
  /bot|crawl|spider|slurp|preview|scanner|python|aiohttp|requests|curl|wget|httpclient|okhttp|go-http|java\/|headless|phantom|puppeteer|playwright|facebookexternalhit|whatsapp|telegram|discord|skype|embedly|quora|pinterest|vkshare|w3c_validator|trendiction|proximic|barkrowler|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|amazonbot|applebot|bingpreview|google-inspectiontool|lighthouse|monitor|uptime|check/i;

// An exact copy of an old iPhone browser string that scanners in data
// centers use as a disguise (iOS 13.2.3, from 2019).
const DISGUISE_PATTERN = /iPhone OS 13_2_3 like Mac OS X/;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  if (!ua) return true;
  // A browser name wrapped in quotes is a script copying a header badly.
  if (ua.startsWith('"')) return true;
  if (!/^Mozilla\/5\.0/.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua)) return true;
  return BOT_PATTERN.test(ua) || DISGUISE_PATTERN.test(ua);
}
