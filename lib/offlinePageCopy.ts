// Saves a copy of a page on the phone (the same cache public/sw.js serves
// from with no signal), so it opens without signal. Only refreshed when
// the saved copy is missing or over 30 minutes old. Browser-only.
const PAGES_CACHE = "vtr-pages-v1";
const REFRESH_AFTER_MS = 30 * 60 * 1000;

export async function savePageCopy(path: string): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window) || navigator.onLine === false) return;

  const cache = await caches.open(PAGES_CACHE);
  const existing = await cache.match(path);
  const savedAt = existing?.headers.get("x-vtr-saved-at");

  if (savedAt && Date.now() - Number(savedAt) < REFRESH_AFTER_MS) return;

  const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  const type = response.headers.get("content-type") ?? "";

  if (!response.ok || response.redirected || !type.includes("text/html")) return;

  const body = await response.blob();
  const headers = new Headers(response.headers);
  headers.set("x-vtr-saved-at", String(Date.now()));

  await cache.put(path, new Response(body, { status: 200, headers }));
}
