// Emails tomorrow's load-out list (lib/loadOut.ts) the evening before, to
// the daily email's recipients. Nothing is sent on a day with no stops.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getBusiness } from "@/lib/business";
import { buildLoadOut } from "@/lib/loadOut";
import { formatQuantity } from "@/lib/loadOutLogic";
import { describeEstimate, loadOutDateLabel } from "@/lib/loadOutFormat";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function sendLoadOutEmail(
  date: string,
  baseUrl: string
): Promise<{ sent: number; stops: number; reason: string | null }> {
  const loadOut = await buildLoadOut(date);

  if (loadOut.stops.length === 0) return { sent: 0, stops: 0, reason: "No stops that day." };

  const { data: settings } = await supabaseServer
    .from("daily_digest_settings")
    .select("recipient_emails")
    .eq("id", 1)
    .maybeSingle();
  const recipients = ((settings?.recipient_emails ?? []) as string[]).filter(Boolean);

  if (recipients.length === 0) return { sent: 0, stops: loadOut.stops.length, reason: "No daily email recipients set." };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: 0, stops: loadOut.stops.length, reason: "RESEND_API_KEY is not set." };

  const biz = await getBusiness();
  const from = `${biz.name} <${process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev"}>`;
  const dayLabel = loadOutDateLabel(date);

  const totalsHtml = loadOut.totals
    .map(
      (t) =>
        `<li><strong>${escapeHtml(t.name)}: ${t.toLoad} ${escapeHtml(t.unit)}</strong> (est. ${formatQuantity(
          Math.round(t.estimated * 10) / 10
        )}${t.stopsWithoutEstimate > 0 ? `, ${t.stopsWithoutEstimate} stop(s) with no history` : ""})</li>`
    )
    .join("");

  const stopsHtml = loadOut.stops
    .map(
      (stop) =>
        `<li style="margin-bottom: 8px;"><strong>${escapeHtml(stop.timeLabel ? `${stop.timeLabel} - ` : "")}${escapeHtml(
          stop.customerName
        )}</strong> (${escapeHtml(stop.service)}${stop.turfSqft ? `, ${stop.turfSqft.toLocaleString("en-US")} sq ft` : ""})<br>${escapeHtml(
          stop.materials.map((m) => `${m.name} ${describeEstimate(m.estimate, m.unit)}`).join(" / ")
        )}${stop.equipment.length ? `<br><span style="color:#6b705c;">Usually: ${escapeHtml(stop.equipment.join(", "))}</span>` : ""}</li>`
    )
    .join("");

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <h2 style="margin: 0 0 8px;">Load-out for ${escapeHtml(dayLabel)}</h2>
      <p style="margin: 0 0 6px;">${loadOut.stops.length} stop${loadOut.stops.length === 1 ? "" : "s"}. Load:</p>
      <ul>${totalsHtml}</ul>
      ${loadOut.equipment.length ? `<p><strong>Equipment:</strong> ${escapeHtml(loadOut.equipment.join(", "))}</p>` : ""}
      <h3 style="margin: 16px 0 6px;">Stops</h3>
      <ul>${stopsHtml}</ul>
      <p><a href="${baseUrl}/my-day/load-out?date=${date}">Open in the app</a></p>
      <p style="color: #6b705c; font-size: 12px;">Estimates use what each customer used before (same service first) or their turf size, with 10% extra rounded up.</p>
    </div>`;

  let sent = 0;
  for (const to of recipients) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: `Load-out for ${dayLabel}`, html }),
    });
    if (response.ok) sent += 1;
    else console.error("Load-out email failed:", response.status, await response.text());
  }

  return { sent, stops: loadOut.stops.length, reason: null };
}
