"use client";

// Website stats (Reports > Website & Speed): counts each page view, then
// when the visitor leaves the page sends how long it was on screen and
// how far they scrolled. Also counts taps on call / text links and on
// quote buttons. Random ids only, nothing personal.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { beacon, newViewId, sessionId, trackSiteEvent, visitorId } from "@/lib/siteTrackClient";

export default function SitePageviewBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    const viewId = newViewId();
    // The site is served from /site/* internally; report the address the
    // visitor actually sees.
    const path = window.location.pathname || pathname || "/";
    const params = new URLSearchParams(window.location.search);
    beacon("/api/metrics/pageview", {
      path,
      viewId,
      referrer: document.referrer || null,
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
      visitorId: visitorId(),
      sessionId: sessionId(),
    });

    let visibleMs = 0;
    let visibleSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    let maxScroll = 0;
    let sent = false;

    const measureScroll = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      const pct = scrollable <= 0 ? 100 : Math.round(((window.scrollY || doc.scrollTop) / scrollable) * 100);
      if (pct > maxScroll) maxScroll = Math.min(100, Math.max(0, pct));
    };
    measureScroll();

    const send = () => {
      if (sent) return;
      if (visibleSince != null) {
        visibleMs += Date.now() - visibleSince;
        visibleSince = null;
      }
      sent = true;
      beacon("/api/metrics/event", { kind: "engagement", viewId, engagedMs: visibleMs, maxScroll });
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (visibleSince != null) {
          visibleMs += Date.now() - visibleSince;
          visibleSince = null;
        }
      } else if (!sent) {
        visibleSince = Date.now();
      }
    };

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a");
      const href = link?.getAttribute("href") ?? "";
      if (href.startsWith("tel:")) trackSiteEvent("call_click");
      else if (href.startsWith("sms:")) trackSiteEvent("text_click");
      else if (href.includes("/request-quote") && !window.location.pathname.startsWith("/request-quote"))
        trackSiteEvent("quote_cta_click");
    };

    window.addEventListener("scroll", measureScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", send);
    document.addEventListener("click", onClick, true);

    return () => {
      window.removeEventListener("scroll", measureScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", send);
      document.removeEventListener("click", onClick, true);
      // In-app navigation to another page ends this view.
      send();
    };
  }, [pathname]);

  return null;
}
