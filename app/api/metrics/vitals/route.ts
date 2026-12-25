// Public beacon for page speed (Core Web Vitals) from the CRM and the
// marketing site (Reports > Website & Speed). Small validated batches
// only; bots dropped; no IP stored.
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isBotUserAgent } from "@/lib/botTraffic";
import { cleanTapDetail, clip, deviceFromUserAgent, isVitalMetric, normalizePath, rateVital } from "@/lib/metricsLogic";

export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent");
  if (isBotUserAgent(ua)) return new NextResponse(null, { status: 204 });

  let body: { app?: unknown; items?: unknown };
  try {
    const text = await request.text();
    if (text.length > 9000) return new NextResponse(null, { status: 204 });
    body = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 204 });
  }

  const app = body.app === "crm" || body.app === "site" ? body.app : null;
  if (!app || !Array.isArray(body.items)) return new NextResponse(null, { status: 204 });

  const device = deviceFromUserAgent(ua);
  const rows = body.items
    .slice(0, 12)
    .map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      const metric = item.name;
      const value = Number(item.value);
      const path = clip(item.path, 300);
      if (!isVitalMetric(metric) || !Number.isFinite(value) || value < 0 || value > 120000 || !path) return null;
      return {
        app,
        path: normalizePath(path),
        metric,
        value,
        rating: rateVital(metric, value),
        device,
        navigation_type: clip(item.navigationType, 30),
        metric_id: clip(item.id, 60),
        detail: metric === "INP" ? cleanTapDetail(item.tap) : null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (rows.length > 0) {
    const { error } = await supabaseServer.from("web_vitals").insert(rows);
    // Before migration 162 those two columns don't exist.
    if (error) {
      await supabaseServer
        .from("web_vitals")
        .insert(rows.map(({ metric_id: _id, detail: _detail, ...row }) => row));
    }
  }

  return new NextResponse(null, { status: 204 });
}
