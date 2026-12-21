export const dynamic = "force-dynamic";
export const revalidate = 0;

// Website & Speed (Ryan, 2026-12-21): website visits and real page speed
// for the website and the CRM, from data the app collects itself
// (migration 146, /api/metrics/*). Vercel's own dashboards still work
// alongside this.
import Link from "next/link";
import { Card, EmptyState, PageShell, PageHeader, StatTile, buttonClass } from "@/app/components/ui";
import { loadSpeedSummary, loadVisitsSummary, type SpeedSummary, type VitalSummary } from "@/lib/siteMetrics";
import { formatVital, rateVital, VITAL_LABEL } from "@/lib/metricsLogic";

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

function SpeedCard({ title, app, speed }: { title: string; app: "crm" | "site"; speed: SpeedSummary }) {
  const vitals = speed.byApp[app];
  const split = speed.phoneVsDesktop[app];
  const slowest = speed.slowestPages[app];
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
  searchParams: Promise<{ days?: string }>;
}) {
  const { days: daysParam } = await searchParams;
  const days = RANGES.includes(Number(daysParam) as (typeof RANGES)[number]) ? Number(daysParam) : 30;

  let visits: Awaited<ReturnType<typeof loadVisitsSummary>> | null = null;
  let speed: SpeedSummary | null = null;
  let loadError: string | null = null;
  try {
    [visits, speed] = await Promise.all([loadVisitsSummary(days), loadSpeedSummary(28)]);
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error);
  }

  const maxDay = visits ? Math.max(1, ...visits.byDay.map((d) => d.visitors)) : 1;
  const conversion =
    visits && visits.visitors > 0 ? `${((visits.quoteRequests / visits.visitors) * 100).toFixed(1)}%` : "-";

  return (
    <PageShell>
      <PageHeader
        kicker="Reports"
        title="Website & Speed"
        actions={RANGES.map((r) => (
          <Link key={r} href={`/reports/website?days=${r}`} className={buttonClass(r === days ? "primary" : "secondary", "sm")}>
            {r} days
          </Link>
        ))}
      />

      {loadError ? (
        <EmptyState
          icon="activity"
          title="Website and speed tracking isn't set up yet"
          body={`Run migration 146 in Supabase, then visits and speed readings start collecting. (${loadError})`}
        />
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

          <div className="grid gap-5 lg:grid-cols-2">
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
          </div>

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
