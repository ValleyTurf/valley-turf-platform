// Public beacon for marketing-site page views (Reports > Website & Speed).
// No auth (visitors have no session), so it only accepts a small,
// validated body, drops bots, and stores no IP address.
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isBotUserAgent } from "@/lib/botTraffic";
import { clip, deviceFromUserAgent, normalizePath, referrerHost } from "@/lib/metricsLogic";

const OWN_HOSTS = ["valleyturfrevival.com", "go.valleyturfrevival.com"];

function header(request: NextRequest, name: string): string | null {
  const value = request.headers.get(name);
  if (!value) return null;
  try {
    return decodeURIComponent(value).slice(0, 80);
  } catch {
    return value.slice(0, 80);
  }
}

export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent");
  if (isBotUserAgent(ua)) return new NextResponse(null, { status: 204 });

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 2000) return new NextResponse(null, { status: 204 });
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 204 });
  }

  const path = clip(body.path, 300);
  if (!path || !path.startsWith("/")) return new NextResponse(null, { status: 204 });

  await supabaseServer.from("site_pageviews").insert({
    path: normalizePath(path),
    referrer_host: referrerHost(clip(body.referrer, 500), OWN_HOSTS),
    utm_source: clip(body.utmSource, 80),
    utm_medium: clip(body.utmMedium, 80),
    utm_campaign: clip(body.utmCampaign, 120),
    device: deviceFromUserAgent(ua),
    country: header(request, "x-vercel-ip-country"),
    region: header(request, "x-vercel-ip-country-region"),
    city: header(request, "x-vercel-ip-city"),
    visitor_id: clip(body.visitorId, 40),
    session_id: clip(body.sessionId, 40),
    view_id: clip(body.viewId, 40),
  });

  return new NextResponse(null, { status: 204 });
}
