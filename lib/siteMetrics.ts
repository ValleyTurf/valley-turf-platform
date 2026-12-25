// Website visits and page speed for Reports > Website & Speed (Ryan,
// 2026-12-21). Reads site_pageviews and web_vitals (migration 146), which
// the app fills itself, plus website quote requests from leads.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { countableReadings, p75, rateVital, VITAL_METRICS, type TapDetail, type VitalMetric } from "@/lib/metricsLogic";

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
  engaged_ms?: number | null;
  max_scroll?: number | null;
};

type EventRow = { created_at: string; event: string; path: string | null; detail: string | null; session_id: string | null };

type VitalRow = {
  app: string;
  path: string;
  metric: string;
  value: number;
  device: string | null;
  created_at: string;
  metric_id?: string | null;
  detail?: TapDetail | null;
};

const PAGE = 1000;
const MAX_ROWS = 30000;

async function fetchAll<T>(table: string, columns: string, sinceIso: string): Promise<T[]> {
  const page = (from: number) =>
    supabaseServer
      .from(table)
      .select(columns, from === 0 ? { count: "exact" } : undefined)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);

  // The first page says how many there are, and the rest load together
  // rather than one after another.
  const first = await page(0);
  if (first.error) throw new Error(`${table}: ${first.error.message}`);
  const total = Math.min(first.count ?? 0, MAX_ROWS);
  const starts: number[] = [];
  for (let from = PAGE; from < total; from += PAGE) starts.push(from);
  const rest = await Promise.all(starts.map(page));

  const out = (first.data ?? []) as T[];
  for (const { data, error } of rest) {
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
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
  // Added with migration 147 (time on page, events). Null before it runs.
  engagement: {
    pagesPerVisit: number | null;
    bounceRate: number | null;
    medianTimeOnPageSec: number | null;
    medianVisitSec: number | null;
    avgScroll: number | null;
    returningVisitors: number;
  };
  landingPages: { path: string; visits: number; quotes: number }[];
  exitPages: { key: string; count: number }[];
  timeByPage: { path: string; views: number; medianSec: number | null; avgScroll: number | null }[];
  hours: number[]; // visits by hour of day (Phoenix), 0-23
  clicks: { call: number; text: number; quoteButton: number };
  form: {
    reached: number;
    started: number;
    sent: number;
    left: number;
    leftAt: { key: string; count: number }[];
  } | null;
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const FIELD_LABEL: Record<string, string> = {
  fullName: "Name",
  email: "Email",
  phone: "Phone",
  smsConsent: "Text consent",
  street: "Street",
  city: "City",
  zip: "ZIP",
  state: "State",
  turfSizeRange: "Turf size",
  howHeard: "How they heard",
  notes: "Notes",
  photos: "Photos",
};

export async function loadVisitsSummary(days: number): Promise<VisitsSummary> {
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const sinceIso = since.toISOString();
  const baseColumns = "created_at, path, referrer_host, utm_source, device, city, region, visitor_id, session_id";
  const [rows, events, leadsResult] = await Promise.all([
    fetchAll<PageviewRow>("site_pageviews", `${baseColumns}, engaged_ms, max_scroll`, sinceIso).catch(() =>
      fetchAll<PageviewRow>("site_pageviews", baseColumns, sinceIso)
    ),
    fetchAll<EventRow>("site_events", "created_at, event, path, detail, session_id", sinceIso).catch(
      () => null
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

  // Per-visit (session) views, oldest first.
  const bySession = new Map<string, PageviewRow[]>();
  for (const r of [...rows].reverse()) {
    const key = r.session_id ?? r.visitor_id ?? r.created_at;
    const list = bySession.get(key) ?? [];
    list.push(r);
    bySession.set(key, list);
  }
  const sessions = [...bySession.entries()];
  const submitSessions = new Set(
    (events ?? []).filter((e) => e.event === "quote_form_submit" && e.session_id).map((e) => e.session_id as string)
  );

  const landing = new Map<string, { visits: number; quotes: number }>();
  for (const [key, views] of sessions) {
    const entry = landing.get(views[0].path) ?? { visits: 0, quotes: 0 };
    entry.visits += 1;
    if (submitSessions.has(key)) entry.quotes += 1;
    landing.set(views[0].path, entry);
  }

  const engagedViews = rows.filter((r) => typeof r.engaged_ms === "number" && (r.engaged_ms as number) > 0);
  const visitSeconds = sessions
    .map(([, views]) => views.reduce((t, v) => t + (v.engaged_ms ?? 0), 0))
    .filter((ms) => ms > 0)
    .map((ms) => ms / 1000);
  const scrolls = rows.filter((r) => typeof r.max_scroll === "number").map((r) => r.max_scroll as number);

  const pageTimes = new Map<string, { views: number; secs: number[]; scrolls: number[] }>();
  for (const r of rows) {
    const entry = pageTimes.get(r.path) ?? { views: 0, secs: [], scrolls: [] };
    entry.views += 1;
    if (typeof r.engaged_ms === "number" && r.engaged_ms > 0) entry.secs.push(r.engaged_ms / 1000);
    if (typeof r.max_scroll === "number") entry.scrolls.push(r.max_scroll);
    pageTimes.set(r.path, entry);
  }

  const visitorSessions = new Map<string, Set<string>>();
  for (const [key, views] of sessions) {
    const v = views[0].visitor_id;
    if (!v) continue;
    const set = visitorSessions.get(v) ?? new Set<string>();
    set.add(key);
    visitorSessions.set(v, set);
  }

  const hours = Array.from({ length: 24 }, () => 0);
  for (const start of sessionStarts) {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", hour: "numeric", hourCycle: "h23" }).format(
        new Date(start.created_at)
      )
    );
    if (hour >= 0 && hour < 24) hours[hour] += 1;
  }

  const countEvent = (name: string) => (events ?? []).filter((e) => e.event === name).length;
  const formSessionsReached = new Set(
    rows.filter((r) => r.path.startsWith("/request-quote")).map((r) => r.session_id ?? r.visitor_id ?? r.created_at)
  ).size;
  const uniqueSessions = (name: string) =>
    new Set((events ?? []).filter((e) => e.event === name).map((e) => e.session_id ?? e.created_at)).size;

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
    engagement: {
      pagesPerVisit: sessions.length ? rows.length / sessions.length : null,
      bounceRate: sessions.length
        ? Math.round((sessions.filter(([, views]) => views.length === 1).length / sessions.length) * 100)
        : null,
      medianTimeOnPageSec: median(engagedViews.map((r) => (r.engaged_ms as number) / 1000)),
      medianVisitSec: median(visitSeconds),
      avgScroll: scrolls.length ? Math.round(scrolls.reduce((a, b) => a + b, 0) / scrolls.length) : null,
      returningVisitors: [...visitorSessions.values()].filter((set) => set.size > 1).length,
    },
    landingPages: [...landing.entries()]
      .map(([path, v]) => ({ path, ...v }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10),
    exitPages: topCounts(sessions.map(([, views]) => views[views.length - 1].path), 8),
    timeByPage: [...pageTimes.entries()]
      .map(([path, v]) => ({
        path,
        views: v.views,
        medianSec: median(v.secs),
        avgScroll: v.scrolls.length ? Math.round(v.scrolls.reduce((a, b) => a + b, 0) / v.scrolls.length) : null,
      }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10),
    hours,
    clicks: { call: countEvent("call_click"), text: countEvent("text_click"), quoteButton: countEvent("quote_cta_click") },
    form: events
      ? {
          reached: formSessionsReached,
          started: uniqueSessions("quote_form_start"),
          sent: uniqueSessions("quote_form_submit"),
          left: uniqueSessions("quote_form_abandon"),
          leftAt: topCounts(
            events
              .filter((e) => e.event === "quote_form_abandon")
              .map((e) => FIELD_LABEL[e.detail ?? ""] ?? (e.detail || "Before typing anything")),
            6
          ),
        }
      : null,
  };
}

export type VitalSummary = {
  metric: VitalMetric;
  p75: number | null;
  samples: number;
  goodPct: number | null;
};

export type SlowTap = {
  path: string;
  what: string | null;
  device: string | null;
  value: number;
  mainly: string | null;
};

export type SpeedSummary = {
  days: number;
  slowestTaps: Record<"crm" | "site", SlowTap[]>;
  tapsByDevice: Record<"crm" | "site", { device: string; p75: number; samples: number }[]>;
  byApp: Record<"crm" | "site", VitalSummary[]>;
  slowestPages: Record<"crm" | "site", { path: string; lcp: number; samples: number }[]>;
  phoneVsDesktop: Record<"crm" | "site", { mobile: number | null; desktop: number | null }>;
};

export async function loadSpeedSummary(days: number): Promise<SpeedSummary> {
  const sinceIso = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
  const baseColumns = "created_at, app, path, metric, value, device";
  const rows = countableReadings(
    await fetchAll<VitalRow>("web_vitals", `${baseColumns}, metric_id, detail`, sinceIso).catch(() =>
      // Before migration 162.
      fetchAll<VitalRow>("web_vitals", baseColumns, sinceIso)
    )
  );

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

  const taps = (app: "crm" | "site") => rows.filter((r) => r.app === app && r.metric === "INP");

  const slowestTaps = (app: "crm" | "site"): SlowTap[] =>
    taps(app)
      .filter((r) => rateVital("INP", Number(r.value)) !== "good")
      .sort((a, b) => Number(b.value) - Number(a.value))
      .slice(0, 8)
      .map((r) => {
        const d = r.detail;
        const parts: [string, number][] = d
          ? [["page was still busy", d.wait], ["our code", d.work], ["drawing the result", d.paint]]
          : [];
        return {
          path: r.path,
          what: d?.what ?? null,
          device: r.device,
          value: Number(r.value),
          mainly: parts.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        };
      });

  const tapsByDevice = (app: "crm" | "site") => {
    const groups = new Map<string, number[]>();
    for (const r of taps(app)) {
      const key = r.device ?? "unknown";
      groups.set(key, [...(groups.get(key) ?? []), Number(r.value)]);
    }
    return [...groups.entries()].map(([device, values]) => ({
      device,
      p75: p75(values) ?? 0,
      samples: values.length,
    }));
  };

  return {
    days,
    slowestTaps: { crm: slowestTaps("crm"), site: slowestTaps("site") },
    tapsByDevice: { crm: tapsByDevice("crm"), site: tapsByDevice("site") },
    byApp: { crm: summarize("crm"), site: summarize("site") },
    slowestPages: { crm: slowest("crm"), site: slowest("site") },
    phoneVsDesktop: { crm: split("crm"), site: split("site") },
  };
}
