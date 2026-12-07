"use client";

// Remembers where a website visitor came from (an ad click, a campaign
// link, Google, Facebook...) so a quote request can say so without asking.
// See lib/attributionCookie.ts. Renders nothing.
import { useEffect } from "react";
import { captureAttribution } from "@/lib/attributionCookie";

export default function AttributionCapture() {
  useEffect(() => {
    try {
      captureAttribution();
    } catch {
      // Cookies blocked; the site works the same without it.
    }
  }, []);

  return null;
}
