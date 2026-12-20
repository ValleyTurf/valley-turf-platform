import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase-server";
import ScanCapture from "./ScanCapture";
import { isBotUserAgent } from "@/lib/botTraffic";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function decodeHeaderValue(value: string | null): string | null {
  if (!value) {
    return null;
  }

  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const { data: campaign, error: campaignError } = await supabaseServer
    .from("campaigns")
    .select("id, slug, destination, capture_leads")
    .eq("slug", slug)
    .single();

  if (campaignError || !campaign) {
    return <div>Campaign not found</div>;
  }

  const headersList = await headers();

  const forwardedFor = headersList.get("x-forwarded-for");

  const ip =
    forwardedFor?.split(",")[0]?.trim() ||
    headersList.get("x-real-ip") ||
    null;

  const city = decodeHeaderValue(
    headersList.get("x-vercel-ip-city")
  );

  const region = decodeHeaderValue(
    headersList.get("x-vercel-ip-country-region")
  );

  const country = decodeHeaderValue(
    headersList.get("x-vercel-ip-country")
  );

  const userAgent = headersList.get("user-agent");

  // Link checkers, crawlers and scripts (email scanners, previews) are
  // sent on without being counted, so clicks reflect real people
  // (lib/botTraffic.ts; Ryan, 2026-12-20).
  if (isBotUserAgent(userAgent)) {
    redirect(campaign.destination);
  }

  const { data: scan, error: scanError } = await supabaseServer
    .from("scans")
    .insert({
      campaign_id: campaign.id,
      user_agent: userAgent,
      ip_address: ip,
      city,
      region,
      country,
    })
    .select("id")
    .single();

  if (scanError) {
    console.error("QR scan insert failed:", scanError);
  }

  if (campaign.capture_leads && scan?.id) {
    return (
      <ScanCapture
        scanId={scan.id}
        campaignId={campaign.id}
        destination={campaign.destination}
      />
    );
  }

  redirect(campaign.destination);
}