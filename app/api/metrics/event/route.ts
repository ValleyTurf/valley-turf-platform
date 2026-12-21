// Public beacon for website events and engagement (Reports > Website &
// Speed): quote form started / sent / left, call and text taps, quote
// button clicks, and time on page + scroll depth for a page view.
// Validated, size-capped, bots dropped, no IP stored.
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isBotUserAgent } from "@/lib/botTraffic";
import { clip, normalizePath } from "@/lib/metricsLogic";

const EVENTS = new Set([
  "quote_form_start",
  "quote_form_submit",
  "quote_form_abandon",
  "call_click",
  "text_click",
  "quote_cta_click",
]);

export async function POST(request: NextRequest) {
  if (isBotUserAgent(request.headers.get("user-agent"))) return new NextResponse(null, { status: 204 });

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 2000) return new NextResponse(null, { status: 204 });
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 204 });
  }

  if (body.kind === "engagement") {
    const viewId = clip(body.viewId, 40);
    const engagedMs = Math.round(Number(body.engagedMs));
    const maxScroll = Math.round(Number(body.maxScroll));
    if (viewId && Number.isFinite(engagedMs) && engagedMs >= 0) {
      await supabaseServer
        .from("site_pageviews")
        .update({
          // Cap at 30 minutes so a tab left open doesn't skew averages.
          engaged_ms: Math.min(engagedMs, 30 * 60 * 1000),
          max_scroll: Number.isFinite(maxScroll) ? Math.min(100, Math.max(0, maxScroll)) : null,
        })
        .eq("view_id", viewId)
        .is("engaged_ms", null);
    }
    return new NextResponse(null, { status: 204 });
  }

  const event = typeof body.event === "string" ? body.event : "";
  if (body.kind !== "event" || !EVENTS.has(event)) return new NextResponse(null, { status: 204 });

  const path = clip(body.path, 300);
  await supabaseServer.from("site_events").insert({
    event,
    path: path ? normalizePath(path) : null,
    detail: clip(body.detail, 60),
    visitor_id: clip(body.visitorId, 40),
    session_id: clip(body.sessionId, 40),
  });

  return new NextResponse(null, { status: 204 });
}
