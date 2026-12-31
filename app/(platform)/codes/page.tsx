export const dynamic = "force-dynamic";
export const revalidate = 0;

import Link from "@/app/components/Link";
import { PageHeader } from "@/app/components/ui";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { getAllCampaignRoi } from "@/lib/campaignRoi";
import { CARD, CardRow, Fold } from "@/app/components/Cards";
import CopyLinkButton from "@/app/components/CopyLinkButton";
import RetireButton from "./RetireButton";
import { formatCurrency } from "@/lib/format";

type Channel = "qr" | "social";

function formatArizonaTime(value: string | null, emptyLabel: string) {
  if (!value) return emptyLabel;

  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/Phoenix",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function normalizeChannel(value: unknown): Channel {
  return value === "social" ? "social" : "qr";
}

async function createCampaign(formData: FormData) {
  "use server";

  const name = String(formData.get("name") ?? "").trim();
  const alias = String(formData.get("alias") ?? "").trim();
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  const destination = String(formData.get("destination") ?? "").trim();
  const captureLeads = formData.get("capture_leads") === "on";
  const channel = normalizeChannel(formData.get("channel"));

  if (!name || !slug || !destination) return;

  await supabaseServer.from("campaigns").insert({
    name,
    alias: alias || null,
    slug,
    destination,
    capture_leads: captureLeads,
    channel,
  });

  revalidatePath("/codes");
  revalidatePath("/dashboard");
}

export default async function CodesPage() {
  const { data: campaigns } = await supabaseServer
    .from("campaigns")
    .select("*")
    .order("created_at", { ascending: false });

  const [{ data: scans }, roiByCampaign] = await Promise.all([
    fetchAllRows<{ campaign_id: string; scanned_at: string }>((from, to) =>
      supabaseServer
        .from("scans")
        .select("campaign_id, scanned_at")
        .order("scanned_at", { ascending: false })
        .order("id")
        .range(from, to)
    ),
    getAllCampaignRoi(),
  ]);

  const baseUrl = "https://go.valleyturfrevival.com/r";

  const campaignsWithStats = (campaigns ?? []).map((campaign) => {
      const trackingUrl = `${baseUrl}/${campaign.slug}`;
      const channel = normalizeChannel(campaign.channel);

      const campaignScans =
        scans.filter((scan) => scan.campaign_id === campaign.id);

      const roi = roiByCampaign.get(campaign.id) ?? null;

      return {
        ...campaign,
        channel,
        displayName: campaign.alias ?? campaign.name,
        trackingUrl,
        totalScans: campaignScans.length,
        lastScan: campaignScans[0]?.scanned_at ?? null,
        revenue: roi?.revenue ?? 0,
        roiPercent: roi?.roiPercent ?? null,
      };
    });

  // Undefined until migration 176 is run, so nothing counts as retired.
  const retired = campaignsWithStats.filter((c) => c.retired_at);
  const current = campaignsWithStats.filter((c) => !c.retired_at);
  const qrCampaigns = current.filter((c) => c.channel === "qr");
  const socialCampaigns = current.filter(
    (c) => c.channel === "social"
  );

  return (
    <main className="min-h-screen bg-[#f5f4ef] p-4 text-[#174734] sm:p-8">
      <div className="mx-auto max-w-[1800px]">
        <PageHeader kicker="Marketing" title="Links & QR Codes" />

        <details className="group mt-8 rounded-2xl border border-[#e7e2d5] bg-white p-4 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="text-lg font-bold text-[#174734]">
                New Campaign
              </h2>
              <p className="mt-1 text-sm text-[#6b705c] group-open:hidden">
                Set up a new trackable QR code or social/bio link.
              </p>
            </div>
            <span
              aria-hidden="true"
              className="shrink-0 text-2xl text-[#9c7a20] transition-transform duration-200 group-open:rotate-45"
            >
              +
            </span>
          </summary>

          <form action={createCampaign} className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-[#174734]">
                Type
              </label>
              <select
                name="channel"
                defaultValue="qr"
                className="mt-1 w-full rounded-xl border border-[#e7e2d5] bg-white p-3 outline-none focus:border-[#d4af37]"
              >
                <option value="qr">QR Code (printed / physical)</option>
                <option value="social">Social Media / Bio Link</option>
              </select>
            </div>

            <div>
              <label className="text-sm font-semibold text-[#174734]">
                Campaign Name
              </label>
              <input
                name="name"
                placeholder="Truck 3 QR"
                required
                className="mt-1 w-full rounded-xl border border-[#e7e2d5] p-3 outline-none focus:border-[#d4af37]"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-[#174734]">
                Display Alias
              </label>
              <input
                name="alias"
                placeholder="Ford F-250 / Instagram Bio"
                className="mt-1 w-full rounded-xl border border-[#e7e2d5] p-3 outline-none focus:border-[#d4af37]"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-[#174734]">
                Slug
              </label>
              <input
                name="slug"
                placeholder="truck3"
                required
                className="mt-1 w-full rounded-xl border border-[#e7e2d5] p-3 outline-none focus:border-[#d4af37]"
              />
              <p className="mt-1 text-xs text-[#6b705c]">
                Creates: go.valleyturfrevival.com/r/truck3
              </p>
            </div>

            <div>
              <label className="text-sm font-semibold text-[#174734]">
                Destination URL
              </label>
              <input
                name="destination"
                placeholder="https://valleyturfrevival.com"
                required
                className="mt-1 w-full rounded-xl border border-[#e7e2d5] p-3 outline-none focus:border-[#d4af37]"
              />
            </div>

            <div className="md:col-span-2 flex items-center gap-2">
              <input
                type="checkbox"
                id="capture_leads"
                name="capture_leads"
                className="h-4 w-4 rounded border-[#e7e2d5] text-[#174734] focus:ring-[#d4af37]"
              />
              <label
                htmlFor="capture_leads"
                className="text-sm font-semibold text-[#174734]"
              >
                Capture lead info before redirecting (shows a quick
                name/phone/email form with a skip option — leave off for
                review or social links)
              </label>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="rounded-xl bg-[#174734] px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-[#226246]"
              >
                + Create Campaign
              </button>
            </div>
          </form>
        </details>

        <section className="mt-5">
          <h2 className="text-lg font-bold text-[#174734]">QR Codes</h2>

          {qrCampaigns.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-[#e7e2d5] bg-white p-6 text-sm text-[#6b705c] shadow-sm">
              No QR code campaigns yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {qrCampaigns.map((code) => (
                <details
                  key={code.id}
                  className="group rounded-2xl border border-[#e7e2d5] bg-white p-5 shadow-sm"
                >
                  <summary className="flex cursor-pointer list-none flex-col gap-4 [&::-webkit-details-marker]:hidden sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-[#174734]">
                          {code.displayName}
                        </h3>
                        <span className="rounded-full bg-[#d4af37] px-2 py-1 text-xs font-bold text-[#174734]">
                          QR
                        </span>
                        {code.capture_leads && (
                          <span className="rounded-full bg-[#174734] px-2 py-1 text-xs font-bold text-white">
                            Capturing Leads
                          </span>
                        )}
                      </div>
                      <p className="mt-1 break-all text-sm text-[#6b705c]">
                        {code.trackingUrl}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <div className="text-right">
                        <p className="text-xs text-[#6b705c]">Scans</p>
                        <p className="text-2xl font-bold text-[#174734]">
                          {code.totalScans}
                        </p>
                        <p className="text-xs text-[#6b705c]">
                          {formatArizonaTime(code.lastScan, "No scans yet")}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-xs text-[#6b705c]">Revenue</p>
                        <p className="text-lg font-bold text-[#174734]">
                          {formatCurrency(code.revenue)}
                        </p>
                        <p
                          className={`text-xs font-semibold ${
                            code.roiPercent !== null && code.roiPercent < 0
                              ? "text-red-600"
                              : "text-[#6b705c]"
                          }`}
                        >
                          {code.roiPercent === null
                            ? "No spend logged"
                            : `${code.roiPercent >= 0 ? "+" : ""}${code.roiPercent.toFixed(0)}% ROI`}
                        </p>
                      </div>

                      <div className="flex flex-col gap-2">
                        <CopyLinkButton
                          url={code.trackingUrl}
                          className="rounded-xl border border-[#174734] px-4 py-2 text-xs font-semibold text-[#174734] shadow-sm transition hover:bg-[#174734] hover:text-white"
                        />
                        <Link
                          href={`/campaigns/${code.slug}`}
                          className="rounded-xl bg-[#174734] px-4 py-2 text-center text-xs font-semibold text-white shadow-sm transition hover:bg-[#1f5a42]"
                        >
                          Details
                        </Link>
                        <RetireButton id={code.id} retired={false} />
                      </div>

                      <span
                        aria-hidden="true"
                        className="text-[#9c7a20] transition-transform duration-200 group-open:rotate-180"
                      >
                        ▾
                      </span>
                    </div>
                  </summary>

                  <div className="mt-5 border-t border-[#e7e2d5] pt-5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl bg-[#f5f4ef] p-3">
                        <p className="text-xs text-[#6b705c]">Campaign</p>
                        <p className="text-sm font-semibold text-[#174734]">
                          {code.name}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f4ef] p-3">
                        <p className="text-xs text-[#6b705c]">Slug</p>
                        <p className="text-sm font-semibold text-[#174734]">
                          /r/{code.slug}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f4ef] p-3">
                        <p className="text-xs text-[#6b705c]">Last Scan</p>
                        <p className="text-sm font-semibold text-[#174734]">
                          {formatArizonaTime(code.lastScan, "No scans yet")}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f4ef] p-3">
                        <p className="text-xs text-[#6b705c]">Total Scans</p>
                        <p className="text-sm font-semibold text-[#174734]">
                          {code.totalScans}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex justify-center rounded-xl border border-[#e7e2d5] bg-white p-4">
                      {/* Drawn only when this campaign is opened. */}
                      {code.channel === "qr" && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/codes/${encodeURIComponent(code.slug)}/qr`}
                          loading="lazy"
                          alt={`${code.displayName} QR code`}
                          className="h-56 w-56"
                        />
                      )}
                    </div>

                    <div className="mt-5 rounded-xl bg-[#f5f4ef] p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#6b705c]">
                        Destination
                      </p>
                      <p className="mt-1 break-all text-sm text-[#174734]">
                        {code.destination}
                      </p>
                    </div>

                    <div className="mt-5 grid gap-3 sm:grid-cols-3">
                      <Link
                        href={`/campaigns/${code.slug}`}
                        className="inline-flex w-full justify-center rounded-xl bg-[#174734] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1f5a42]"
                      >
                        View Details
                      </Link>

                      <CopyLinkButton url={code.trackingUrl} />

                      <a
                        href={`/codes/${encodeURIComponent(code.slug)}/qr`}
                        download={`${code.slug}-qr.png`}
                        className="inline-flex w-full justify-center rounded-xl bg-[#174734] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#226246]"
                      >
                        Download PNG
                      </a>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>

        <section className="mt-5">
          <h2 className="text-lg font-bold text-[#174734]">
            Social & Bio Links
          </h2>

          {socialCampaigns.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-[#e7e2d5] bg-white p-6 text-sm text-[#6b705c] shadow-sm">
              No social/bio link campaigns yet. Create one above with type
              &quot;Social Media / Bio Link&quot;.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {socialCampaigns.map((code) => (
                <div
                  key={code.id}
                  className="flex flex-col gap-4 rounded-2xl border border-[#e7e2d5] bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-[#174734]">
                        {code.displayName}
                      </h3>
                      {code.capture_leads && (
                        <span className="rounded-full bg-[#174734] px-2 py-1 text-xs font-bold text-white">
                          Capturing Leads
                        </span>
                      )}
                    </div>
                    <p className="mt-1 break-all text-sm text-[#6b705c]">
                      {code.trackingUrl}
                    </p>
                    <p className="mt-1 truncate text-xs text-[#6b705c]">
                      → {code.destination}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-4">
                    <div className="text-right">
                      <p className="text-xs text-[#6b705c]">Clicks</p>
                      <p className="text-2xl font-bold text-[#174734]">
                        {code.totalScans}
                      </p>
                      <p className="text-xs text-[#6b705c]">
                        {formatArizonaTime(code.lastScan, "No clicks yet")}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-xs text-[#6b705c]">Revenue</p>
                      <p className="text-lg font-bold text-[#174734]">
                        {formatCurrency(code.revenue)}
                      </p>
                      <p
                        className={`text-xs font-semibold ${
                          code.roiPercent !== null && code.roiPercent < 0
                            ? "text-red-600"
                            : "text-[#6b705c]"
                        }`}
                      >
                        {code.roiPercent === null
                          ? "No spend logged"
                          : `${code.roiPercent >= 0 ? "+" : ""}${code.roiPercent.toFixed(0)}% ROI`}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2">
                      <CopyLinkButton
                        url={code.trackingUrl}
                        className="rounded-xl border border-[#174734] px-4 py-2 text-xs font-semibold text-[#174734] shadow-sm transition hover:bg-[#174734] hover:text-white"
                      />
                      <Link
                        href={`/campaigns/${code.slug}`}
                        className="rounded-xl bg-[#174734] px-4 py-2 text-center text-xs font-semibold text-white shadow-sm transition hover:bg-[#1f5a42]"
                      >
                        Details
                      </Link>
                      <RetireButton id={code.id} retired={false} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {retired.length > 0 && (
          <div className="mt-5">
            <Fold title="Retired" status={retired.length}>
              <div className="mt-4 grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
                {retired.map((code) => (
                  <div key={code.id} className={CARD}>
                    <CardRow
                      title={
                        <Link href={`/campaigns/${code.slug}`} className="hover:underline">
                          {code.displayName}
                        </Link>
                      }
                      sub={`${code.channel === "qr" ? "QR code" : "Link"} · ${code.totalScans} ${code.channel === "qr" ? "scan" : "click"}${code.totalScans === 1 ? "" : "s"} · ${formatCurrency(code.revenue)}`}
                      value={<RetireButton id={code.id} retired />}
                    />
                  </div>
                ))}
              </div>
            </Fold>
          </div>
        )}
      </div>
    </main>
  );
}
