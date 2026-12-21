// Website visits and page speed for Reports > Website & Speed (Ryan,
// 2026-12-21). Reads site_pageviews and web_vitals (migration 146), which
// the app fills itself, plus website quote requests from leads.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { p75, rateVital, VITAL_METRICS, type VitalMetric } from "@/lib/metricsLogic";

type PageviewRow = {
  created_at: string;
  path: string;
  referrer_host: string | null;
  utm_source: string | null;
  device: string | null;
  city: string | null;
  region: string | null;
  visitor_id: string | null;
  session_id: string | null;
};

type VitalRow = { app: string; path: string; metric: string; value: number; device: string | null };

const PAGE = 1000;
const MAX_ROWS = 30000;

async function fetchAll<T>(table: string, columns: string, sinceIso: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabaseServer
      .from(table)
      .select(columns)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

function phoenixDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(new Date(iso));
}

function topCounts(values: (string | null)[], limit: number): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const key = v ?? "";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export type VisitsSummary = {
  days: number;
  pageviews: number;
  visitors: number;
  visits: number;
  quoteRequests: number;
  byDay: { day: string; pageviews: number; visitors: number }[];
  topPages: { key: string; count: number }[];
  sources: { key: string; count: number }[];
  devices: { key: string; count: number }[];
  cities: { key: string; count: number }[];
};

export async function loadVisitsSummary(days: number): Promise<VisitsSummary> {
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const sinceIso = since.toISOString();
  const [rows, leadsResult] = await Promise.all([
    fetchAll<PageviewRow>(
      "site_pageviews",
      "created_at, path, referrer_host, utm_source, device, city, region, visitor_id, session_id",
      sinceIso
    ),
    supabaseServer
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("source", "Website Form")
      .gte("created_at", sinceIso),
  ]);

  const dayMap = new Map<string, { pageviews: number; visitors: Set<string> }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = phoenixDay(new Date(Date.now() - i * 24 * 3600 * 1000).toISOString());
    dayMap.set(d, { pageviews: 0, visitors: new Set() });
  }
  for (const r of rows) {
    const entry = dayMap.get(phoenixDay(r.created_at));
    if (!entry) continue;
    entry.pageviews += 1;
    entry.visitors.add(r.visitor_id ?? r.session_id ?? r.created_at);
  }

  const sessionsFirst = new Map<string, PageviewRow>();
  for (const r of [...rows].reverse()) {
    const key = r.session_id ?? r.visitor_id ?? r.created_at;
    if (!sessionsFirst.has(key)) sessionsFirst.set(key, r);
  }
  const sessionStarts = [...sessionsFirst.values()];

  return {
    days,
    pageviews: rows.length,
    visitors: new Set(rows.map((r) => r.visitor_id ?? r.session_id ?? r.created_at)).size,
    visits: sessionStarts.length,
    quoteRequests: leadsResult.count ?? 0,
    byDay: [...dayMap.entries()].map(([day, v]) => ({ day, pageviews: v.pageviews, visitors: v.visitors.size })),
    topPages: topCounts(rows.map((r) => r.path), 10),
    sources: topCounts(
      sessionStarts.map((r) => (r.utm_source ? `${r.utm_source} (tagged link)` : r.referrer_host ?? "Direct / typed in")),
      8
    ),
    devices: topCounts(sessionStarts.map((r) => r.device ?? "unknown"), 3),
    cities: topCounts(
      sessionStarts.map((r) => (r.city ? `${r.city}${r.region ? `, ${r.region}` : ""}` : "Unknown")),
      8
    ),
  };
}

export type VitalSummary = {
  metric: VitalMetric;
  p75: number | null;
  samples: number;
  goodPct: number | null;
};

export type SpeedSummary = {
  days: number;
  byApp: Record<"crm" | "site", VitalSummary[]>;
  slowestPages: Record<"crm" | "site", { path: string; lcp: number; samples: number }[]>;
  phoneVsDesktop: Record<"crm" | "site", { mobile: number | null; desktop: number | null }>;
};

export async function loadSpeedSummary(days: number): Promise<SpeedSummary> {
  const sinceIso = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
  const rows = await fetchAll<VitalRow>("web_vitals", "app, path, metric, value, device", sinceIso);

  const summarize = (app: "crm" | "site"): VitalSummary[] =>
    VITAL_METRICS.map((metric) => {
      const values = rows.filter((r) => r.app === app && r.metric === metric).map((r) => Number(r.value));
      const good = values.filter((v) => rateVital(metric, v) === "good").length;
      return {
        metric,
        p75: p75(values),
        samples: values.length,
        goodPct: values.length ? Math.round((good / values.length) * 100) : null,
      };
    });

  const slowest = (app: "crm" | "site") => {
    const byPath = new Map<string, number[]>();
    for (const r of rows) {
      if (r.app !== app || r.metric !== "LCP") continue;
      const list = byPath.get(r.path) ?? [];
      list.push(Number(r.value));
      byPath.set(r.path, list);
    }
    return [...byPath.entries()]
      .filter(([, values]) => values.length >= 3)
      .map(([path, values]) => ({ path, lcp: p75(values) ?? 0, samples: values.length }))
      .sort((a, b) => b.lcp - a.lcp)
      .slice(0, 8);
  };

  const split = (app: "crm" | "site") => {
    const lcp = rows.filter((r) => r.app === app && r.metric === "LCP");
    return {
      mobile: p75(lcp.filter((r) => r.device === "mobile").map((r) => Number(r.value))),
      desktop: p75(lcp.filter((r) => r.device === "desktop").map((r) => Number(r.value))),
    };
  };

  return {
    days,
    byApp: { crm: summarize("crm"), site: summarize("site") },
    slowestPages: { crm: slowest("crm"), site: slowest("site") },
    phoneVsDesktop: { crm: split("crm"), site: split("site") },
  };
}
