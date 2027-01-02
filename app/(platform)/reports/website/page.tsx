export const dynamic = "force-dynamic";
export const revalidate = 0;

// Website & Speed (Ryan, 2026-12-21): website visits and real page speed
// for the website and the CRM, from data the app collects itself
// (migration 146, /api/metrics/*). Vercel's own dashboards still work
// alongside this.
import Link from "@/app/components/Link";
import { Card, EmptyState, PageShell, PageHeader, StatTile, buttonClass } from "@/app/components/ui";
import { loadSpeedSummary, loadVisitsSummary, type SpeedSummary, type VitalSummary } from "@/lib/siteMetrics";
import { formatVital, rateVital, VITAL_LABEL } from "@/lib/metricsLogic";
import { loadSearchConsole, type SearchConsoleView } from "@/lib/searchConsole";
import { listSkippedCities } from "@/lib/skippedSearchCities";
import SeoLinks from "../SeoLinks";
import SearchExplorer from "./SearchExplorer";
import { getGoogleConnection, googleOAuthConfigured } from "@/lib/googleOAuth";

const RANGES = [7, 30, 90] as const;

function ratingClass(summary: VitalSummary): string {
  if (summary.p75 == null) return "text-[#b5b2a5]";
  const rating = rateVital(summary.metric, summary.p75);
  return rating === "good" ? "text-green-700" : rating === "poor" ? "text-red-700" : "text-amber-700";
}

function ratingWord(summary: VitalSummary): string {
  if (summary.p75 == null) return "No data yet";
  const rating = rateVital(summary.metric, summary.p75);
  return rating === "good" ? "Good" : rating === "poor" ? "Slow" : "Okay";
}

function shortDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function secs(value: number | null): string {
  if (value == null) return "-";
  const total = Math.round(value);
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
}

function hourLabel(hour: number): string {
  if (hour === 0) return "12a";
  if (hour === 12) return "12p";
  return hour < 12 ? `${hour}a` : `${hour - 12}p`;
}

type GoogleStatus = { oauthReady: boolean; email: string | null; flash: string | null; flashMsg: string | null };

const FLASH: Record<string, string> = {
  connected: "Google is connected.",
  disconnected: "Google is disconnected.",
  not_configured: "Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel first, then redeploy.",
  admin_only: "Only an admin can connect Google.",
};

function GoogleSearchSection({
  view,
  days,
  google,
  skippedCities,
}: {
  view: SearchConsoleView;
  days: number;
  google: GoogleStatus;
  skippedCities: string[];
}) {
  const flash = google.flash ? (google.flash === "error" ? `Couldn't connect: ${google.flashMsg ?? "unknown error"}` : FLASH[google.flash]) : null;
  const connectButton = (
    <a href="/api/google/connect" className={buttonClass("primary", "sm")}>
      Connect Google
    </a>
  );
  if (!view.ok) {
    return (
      <Card title="What people searched on Google" icon="search">
        {flash && <p className="mb-3 rounded-lg bg-[#faf4e3] px-3 py-2 text-sm font-semibold text-[#9c7a20]">{flash}</p>}
        <p className="text-sm text-[#6b705c]">
          {view.reason === "not_configured"
            ? google.oauthReady
              ? "Connect the Google account that owns your Search Console (read-only)."
              : "Not connected yet. Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel, redeploy, then click Connect Google here."
            : view.reason === "reconnect"
              ? "Google needs you to connect again (the approval was removed or expired)."
              : view.reason === "no_property"
                ? google.email
                  ? "Connected, but that Google account doesn't have a Search Console property for the website."
                  : "Connect the Google account that owns your Search Console (read-only)."
                : `Search Console error: ${view.message}`}
        </p>
        {google.oauthReady && (!google.email || view.reason === "reconnect") && <div className="mt-3">{connectButton}</div>}
      </Card>
    );
  }
  return (
    <>
      <h2 className="pt-2 text-xl font-bold">Google search, last {days} days</h2>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile center label="Showed up in searches" value={view.totals.impressions.toLocaleString("en-US")} icon="search" />
        <StatTile center label="Clicks from Google" value={view.totals.clicks.toLocaleString("en-US")} icon="target" tone="good" />
        <StatTile center label="Click rate" value={`${(view.totals.ctr * 100).toFixed(1)}%`} icon="percent" />
        <StatTile
          center
          label="Average position"
          value={view.totals.position ? view.totals.position.toFixed(1) : "-"}
          icon="trending-up"
          hint="1 = top of Google"
        />
      </section>
      <SearchExplorer
        queries={view.queries}
        pages={view.pages}
        opportunities={view.opportunities}
        skippedCities={skippedCities}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b705c]">
        <p>
          From Google Search Console ({view.site}), {view.startDate} to {view.endDate}. Google runs about 2-3 days
          behind and hides very rare searches for privacy.
          {google.email ? ` Connected as ${google.email}.` : ""}
        </p>
        {google.email && (
          <form action="/api/google/disconnect" method="post">
            <button type="submit" className="font-semibold underline hover:text-[#174734]">
              Disconnect Google
            </button>
          </form>
        )}
      </div>
      {flash && <p className="rounded-lg bg-[#eef4ee] px-3 py-2 text-sm font-semibold text-[#174734]">{flash}</p>}
    </>
  );
}

function FunnelStep({ label, value, of }: { label: string; value: number; of: number }) {
  const pct = of > 0 ? Math.round((value / of) * 100) : null;
  return (
    <div className="flex-1 rounded-xl bg-[#faf9f4] p-3 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#6b705c]">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-[#6b705c]">{pct != null ? `${pct}%` : "\u00a0"}</p>
    </div>
  );
}

function SpeedCard({ title, app, speed }: { title: string; app: "crm" | "site"; speed: SpeedSummary }) {
  const vitals = speed.byApp[app];
  const split = speed.phoneVsDesktop[app];
  const slowest = speed.slowestPages[app];
  const slowTaps = speed.slowestTaps[app];
  const deviceName: Record<string, string> = { mobile: "phones", tablet: "tablets", desktop: "computers" };
  const total = vitals.find((v) => v.metric === "LCP")?.samples ?? 0;
  return (
    <Card title={title} icon={app === "crm" ? "layout-dashboard" : "trending-up"}>
      {total === 0 ? (
        <p className="text-sm text-[#6b705c]">No speed readings yet. They start coming in as people open pages.</p>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-[#f0ece2]">
            {vitals.map((v) => (
              <li key={v.metric} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{VITAL_LABEL[v.metric]}</span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-[#6b705c]">{v.goodPct != null ? `${v.goodPct}% good` : ""}</span>
                  <span className={`w-14 text-right font-bold tabular-nums ${ratingClass(v)}`}>{formatVital(v.metric, v.p75)}</span>
                  <span className={`w-20 text-right text-xs font-semibold ${ratingClass(v)}`}>{ratingWord(v)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#6b705c]">
            Page shows (typical): phones {formatVital("LCP", split.mobile)}, computers {formatVital("LCP", split.desktop)}.
            Numbers are the 75th percentile, the way Google grades pages.
          </p>
          {slowTaps.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6b705c]">Slowest taps</p>
              <p className="mt-1 text-xs text-[#6b705c]">
                Typical:{" "}
                {speed.tapsByDevice[app]
                  .map((d) => `${deviceName[d.device] ?? d.device} ${formatVital("INP", d.p75)} (${d.samples})`)
                  .join(", ")}
              </p>
              <ul className="mt-1 divide-y divide-[#f0ece2]">
                {slowTaps.map((t, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-mono text-xs">{t.path}</span>
                      {t.what && (
                        <span className="block truncate text-xs text-[#6b705c]">
                          {t.what}
                          {t.mainly ? ` (${t.mainly})` : ""}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatVital("INP", t.value)}{" "}
                      <span className="text-xs text-[#9c9887]">{t.device ? deviceName[t.device] ?? t.device : ""}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {slowest.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6b705c]">Slowest pages</p>
              <ul className="mt-1 divide-y divide-[#f0ece2]">
                {slowest.map((p) => (
                  <li key={p.path} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="truncate font-mono text-xs">{p.path}</span>
                    <span className="shrink-0 tabular-nums">
                      {formatVital("LCP", p.lcp)} <span className="text-xs text-[#9c9887]">({p.samples})</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function CountList({ rows, empty }: { rows: { key: string; count: number }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-[#6b705c]">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate">{r.key || "(none)"}</span>
            <span className="shrink-0 font-semibold tabular-nums">{r.count.toLocaleString("en-US")}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-[#f0ece2]">
            <div className="h-1.5 rounded-full bg-[#174734]" style={{ width: `${Math.max(4, (r.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function WebsiteAndSpeedPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; google?: string; msg?: string }>;
}) {
  const { days: daysParam, google: googleFlash, msg } = await searchParams;
  const days = RANGES.includes(Number(daysParam) as (typeof RANGES)[number]) ? Number(daysParam) : 30;

  const searchPromise = listSkippedCities().then(async (skippedCities) => ({
    skippedCities,
    search: await loadSearchConsole(days, new Set(skippedCities)),
  }));
  let visits: Awaited<ReturnType<typeof loadVisitsSummary>> | null = null;
  let speed: SpeedSummary | null = null;
  let loadError: string | null = null;
  try {
    [visits, speed] = await Promise.all([loadVisitsSummary(days), loadSpeedSummary(28)]);
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error);
  }

  const [{ search, skippedCities }, connection] = await Promise.all([searchPromise, getGoogleConnection()]);
  const google: GoogleStatus = {
    oauthReady: googleOAuthConfigured(),
    email: connection?.email ?? null,
    flash: googleFlash ?? null,
    flashMsg: msg ?? null,
  };
  const maxDay = visits ? Math.max(1, ...visits.byDay.map((d) => d.visitors)) : 1;
  // Rate uses quote forms sent by tracked visitors (site_events), not all
  // website leads, so leads from before tracking started can't push it
  // over 100%.
  const conversion =
    visits && visits.visitors > 0 && visits.form
      ? `${Math.min(100, (visits.form.sent / visits.visitors) * 100).toFixed(1)}%`
      : "-";

  return (
    <PageShell>
      <PageHeader
        kicker="Marketing"
        title="Website & Speed"
        actions={<SeoLinks on="Website & Speed" />}
      />
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {RANGES.map((r) => (
          <Link key={r} href={`/reports/website?days=${r}`} className={buttonClass(r === days ? "primary" : "secondary", "sm")}>
            {r} days
          </Link>
        ))}
      </div>

      {loadError ? (
        <EmptyState
          icon="activity"
          title="Website and speed tracking isn't set up yet"
          body={`Run migration 146 in Supabase, then visits and speed readings start collecting. (${loadError})`}
        />
      ) : null}
      {loadError ? (
        <GoogleSearchSection view={search} days={days} google={google} skippedCities={skippedCities} />
      ) : visits && speed ? (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatTile center label="Visitors" value={visits.visitors.toLocaleString("en-US")} icon="users" />
            <StatTile center label="Visits" value={visits.visits.toLocaleString("en-US")} icon="activity" />
            <StatTile center label="Page views" value={visits.pageviews.toLocaleString("en-US")} icon="file-text" />
            <StatTile center label="Quote requests" value={visits.quoteRequests} icon="target" tone="good" />
            <StatTile center label="Visitors who asked" value={conversion} icon="percent" hint="for a quote" />
          </section>

          <Card title={`Visitors per day, last ${days} days`} icon="chart-column">
            {visits.pageviews === 0 ? (
              <p className="text-sm text-[#6b705c]">No visits counted yet. Counting started when this page was added.</p>
            ) : (
              <div className="flex h-40 items-end gap-[2px]">
                {visits.byDay.map((d) => (
                  <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${shortDay(d.day)}: ${d.visitors} visitors, ${d.pageviews} page views`}>
                    <div
                      className="w-full rounded-t-sm bg-[#174734] transition group-hover:bg-[#d4af37]"
                      style={{ height: `${Math.max(d.visitors ? 4 : 1, (d.visitors / maxDay) * 100)}%` }}
                    />
                  </div>
                ))}
              </div>
            )}
            {visits.byDay.length > 0 && (
              <div className="mt-2 flex justify-between text-[11px] text-[#9c9887]">
                <span>{shortDay(visits.byDay[0].day)}</span>
                <span>{shortDay(visits.byDay[visits.byDay.length - 1].day)}</span>
              </div>
            )}
          </Card>

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatTile center label="Pages per visit" value={visits.engagement.pagesPerVisit?.toFixed(1) ?? "-"} />
            <StatTile center label="Time on a page" value={secs(visits.engagement.medianTimeOnPageSec)} hint="typical" />
            <StatTile center label="Visit length" value={secs(visits.engagement.medianVisitSec)} hint="typical" />
            <StatTile
              center
              label="Left after 1 page"
              value={visits.engagement.bounceRate != null ? `${visits.engagement.bounceRate}%` : "-"}
            />
            <StatTile
              center
              label="Scrolled"
              value={visits.engagement.avgScroll != null ? `${visits.engagement.avgScroll}%` : "-"}
              hint="of the page, on average"
            />
            <StatTile center label="Came back" value={visits.engagement.returningVisitors} hint="visitors, 2+ visits" />
          </section>

          <div className="gap-5 lg:columns-2 min-[106rem]:columns-3 [&>*]:mb-5 [&>*]:break-inside-avoid">
            <Card title="Quote form" icon="file-text">
              {visits.form ? (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <FunnelStep label="Opened form" value={visits.form.reached} of={visits.form.reached} />
                    <FunnelStep label="Started typing" value={visits.form.started} of={visits.form.reached} />
                    <FunnelStep label="Sent" value={visits.form.sent} of={visits.form.reached} />
                  </div>
                  <p className="text-sm">
                    <span className="font-bold">{visits.form.left}</span> started the form and left without sending it.
                  </p>
                  {visits.form.leftAt.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6b705c]">Last field before leaving</p>
                      <div className="mt-2">
                        <CountList rows={visits.form.leftAt} empty="" />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#6b705c]">Run migration 147 to start tracking the quote form.</p>
              )}
            </Card>

            <Card title="Taps and clicks" icon="phone-call">
              <ul className="divide-y divide-[#f0ece2] text-sm">
                <li className="flex justify-between py-2">
                  <span>&quot;Get a quote&quot; buttons clicked</span>
                  <span className="font-bold tabular-nums">{visits.clicks.quoteButton}</span>
                </li>
                <li className="flex justify-between py-2">
                  <span>Call taps</span>
                  <span className="font-bold tabular-nums">{visits.clicks.call}</span>
                </li>
                <li className="flex justify-between py-2">
                  <span>Text us taps</span>
                  <span className="font-bold tabular-nums">{visits.clicks.text}</span>
                </li>
              </ul>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#6b705c]">Busiest hours (visits)</p>
              <div className="mt-2 flex h-20 items-end gap-[2px]">
                {visits.hours.map((count, hour) => {
                  const max = Math.max(1, ...visits!.hours);
                  return (
                    <div key={hour} className="flex h-full flex-1 items-end" title={`${hourLabel(hour)}: ${count} visits`}>
                      <div className="w-full rounded-t-sm bg-[#174734]" style={{ height: `${count ? Math.max(6, (count / max) * 100) : 2}%` }} />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-[#9c9887]">
                <span>12a</span>
                <span>6a</span>
                <span>12p</span>
                <span>6p</span>
                <span>11p</span>
              </div>
            </Card>

          <Card title="Landing pages (first page of a visit)" icon="target" padded={false}>
            {visits.landingPages.length === 0 ? (
              <p className="p-5 text-sm text-[#6b705c]">No visits yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[#faf9f4] text-left text-xs uppercase tracking-[0.06em] text-[#6b705c]">
                  <tr>
                    <th className="px-5 py-2 font-semibold">Page</th>
                    <th className="px-3 py-2 text-right font-semibold">Visits</th>
                    <th className="px-3 py-2 text-right font-semibold">Sent a quote</th>
                    <th className="px-5 py-2 text-right font-semibold">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece2]">
                  {visits.landingPages.map((row) => (
                    <tr key={row.path}>
                      <td className="max-w-0 truncate px-5 py-2 font-mono text-xs">{row.path}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.visits}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.quotes}</td>
                      <td className="px-5 py-2 text-right tabular-nums">
                        {row.visits ? `${Math.round((row.quotes / row.visits) * 100)}%` : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Time on each page" icon="clock" padded={false}>
            {visits.timeByPage.length === 0 ? (
              <p className="p-5 text-sm text-[#6b705c]">No visits yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[#faf9f4] text-left text-xs uppercase tracking-[0.06em] text-[#6b705c]">
                  <tr>
                    <th className="px-5 py-2 font-semibold">Page</th>
                    <th className="px-3 py-2 text-right font-semibold">Views</th>
                    <th className="px-3 py-2 text-right font-semibold">Typical time</th>
                    <th className="px-5 py-2 text-right font-semibold">Scrolled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece2]">
                  {visits.timeByPage.map((row) => (
                    <tr key={row.path}>
                      <td className="max-w-0 truncate px-5 py-2 font-mono text-xs">{row.path}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.views}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{secs(row.medianSec)}</td>
                      <td className="px-5 py-2 text-right tabular-nums">{row.avgScroll != null ? `${row.avgScroll}%` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

            <Card title="Top pages" icon="file-text">
              <CountList rows={visits.topPages} empty="No page views yet." />
            </Card>
            <Card title="Where visitors came from" icon="megaphone">
              <CountList rows={visits.sources} empty="No visits yet." />
            </Card>
            <Card title="Cities" icon="map">
              <CountList rows={visits.cities} empty="No visits yet." />
            </Card>
            <Card title="Devices" icon="layout-dashboard">
              <CountList rows={visits.devices} empty="No visits yet." />
            </Card>
            <Card title="Last page before leaving" icon="log-out">
              <CountList rows={visits.exitPages} empty="No visits yet." />
            </Card>
          </div>

          <GoogleSearchSection view={search} days={days} google={google} skippedCities={skippedCities} />

          <h2 className="pt-2 text-xl font-bold">Page speed, last 28 days</h2>
          <div className="grid gap-5 lg:grid-cols-2">
            <SpeedCard title="Website" app="site" speed={speed} />
            <SpeedCard title="CRM" app="crm" speed={speed} />
          </div>
        </>
      ) : null}
    </PageShell>
  );
}
