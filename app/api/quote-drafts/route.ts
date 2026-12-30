// Public beacon: keeps the contact details from a website quote form that
// was started but not sent (app/request-quote says so next to the phone
// box). Only saved with a full phone number or email. Nothing is ever
// sent to the person automatically; Leads lists them for a personal call
// or email. Bots dropped, size-capped, no IP stored.
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isBotUserAgent } from "@/lib/botTraffic";
import { clip } from "@/lib/metricsLogic";
import { draftIsReachable } from "@/lib/quoteDraftLogic";
import { sanitizeAttribution } from "@/lib/leadAttributionLogic";
import { cleanHowHeard } from "@/lib/howHeardOptions";
import { looksLikeSpam } from "@/lib/spamLogic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Far above real traffic; stops a script from filling the table.
const MAX_PER_HOUR = 60;
const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  if (isBotUserAgent(request.headers.get("user-agent"))) return done();

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 8000) return done();
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return done();
  }

  const id = typeof body.id === "string" && UUID.test(body.id) ? body.id : null;
  const phone = clip(body.phone, 40);
  const email = clip(body.email, 200);
  if (!id || !draftIsReachable({ phone, email })) return done();
  if (
    looksLikeSpam({
      name: clip(body.fullName, 120),
      email,
      street: clip(body.street, 200),
      city: clip(body.city, 80),
      zip: clip(body.zip, 12),
      trap: clip(body.trap, 40),
    })
  ) {
    return done();
  }

  const { count } = await supabaseServer
    .from("quote_drafts")
    .select("id", { count: "exact", head: true })
    .gte("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= MAX_PER_HOUR) return done();

  const { error } = await supabaseServer.from("quote_drafts").upsert({
    id,
    updated_at: new Date().toISOString(),
    full_name: clip(body.fullName, 120),
    phone,
    email,
    street: clip(body.street, 200),
    city: clip(body.city, 80),
    zip: clip(body.zip, 12),
    turf_size_range: clip(body.turfSizeRange, 30),
    notes: clip(body.notes, 1500),
    how_heard: cleanHowHeard(clip(body.howHeard, 40)),
    last_field: clip(body.lastField, 40),
    attribution: sanitizeAttribution(body.attribution),
  });
  if (error) console.error("quote draft save failed:", error.message);

  return done();
}
