// Google Search Console in the CRM (Ryan, 2026-12-21): what people
// searched on Google before finding the website, how often the site
// showed up, clicks, and average position. Read-only. Signs in with the
// Google account connected through "Connect Google" (lib/googleOAuth.ts)
// when there is one; otherwise with a service account key in
// GOOGLE_SEARCH_CONSOLE_KEY (which must be a user on the property; new
// service accounts currently can't be added because of a Google bug).
// GSC_SITE_URL is optional (e.g. "sc-domain:valleyturfrevival.com");
// without it the first property the account can see is used.
import "server-only";
import { buildSignedJwt, parseServiceAccountKey } from "@/lib/searchConsoleAuth";
import { findOpportunities, type Opportunity } from "@/lib/searchOpportunitiesLogic";
import { PAGE_UPDATES } from "@/app/site/pageUpdates";
import { accessTokenFromRefresh, getGoogleConnection } from "@/lib/googleOAuth";

const API = "https://www.googleapis.com/webmasters/v3";

let cachedToken: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;

  const connection = await getGoogleConnection();
  if (connection) {
    const { token, expiresIn } = await accessTokenFromRefresh(connection.refreshToken);
    cachedToken = { token, expiresAt: Date.now() + expiresIn * 1000 };
    return token;
  }

  const key = parseServiceAccountKey(process.env.GOOGLE_SEARCH_CONSOLE_KEY);
  if (!key) throw new Error("NOT_CONFIGURED");
  const assertion = buildSignedJwt(key, Math.floor(Date.now() / 1000));
  const response = await fetch(key.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    cache: "no-store",
  });
  const json = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(`Google sign-in failed: ${json.error_description ?? json.error ?? response.status}`);
  }
  cachedToken = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

async function google<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const json = (await response.json()) as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(`Search Console: ${json.error?.message ?? response.status}`);
  return json;
}

async function siteUrl(): Promise<string> {
  const configured = process.env.GSC_SITE_URL?.trim();
  if (configured) return configured;
  const { siteEntry } = await google<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("/sites");
  const sites = (siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
  const preferred =
    sites.find((s) => s.siteUrl.startsWith("sc-domain:")) ??
    sites.find((s) => s.siteUrl.includes("valleyturfrevival.com")) ??
    sites[0];
  if (!preferred) throw new Error("NO_PROPERTY");
  return preferred.siteUrl;
}

type Row = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };

export type SearchRow = { key: string; clicks: number; impressions: number; ctr: number; position: number };

export type SearchConsoleView =
  | {
      ok: true;
      site: string;
      startDate: string;
      endDate: string;
      totals: { clicks: number; impressions: number; ctr: number; position: number };
      queries: SearchRow[];
      opportunities: Opportunity[];
      pages: SearchRow[];
      byDay: { day: string; clicks: number; impressions: number }[];
    }
  | { ok: false; reason: "not_configured" | "no_property" | "reconnect" | "error"; message?: string };

function ymd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

function toRows(rows: Row[] | undefined, stripHost = false): SearchRow[] {
  return (rows ?? []).map((r) => {
    const raw = r.keys?.[0] ?? "";
    const key = stripHost ? pathOf(raw) : raw;
    return { key, clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position };
  });
}

export async function loadSearchConsole(days: number, skippedCities: ReadonlySet<string> = new Set()): Promise<SearchConsoleView> {
  try {
    const site = await siteUrl();
    // Search Console data runs about 2-3 days behind.
    const end = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    const start = new Date(end.getTime() - (days - 1) * 24 * 3600 * 1000);
    const base = { startDate: ymd(start), endDate: ymd(end) };
    const path = `/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
    const query = (body: object) => google<{ rows?: Row[] }>(path, { method: "POST", body: JSON.stringify({ ...base, ...body }) });
    // The same number of days right before, to show what's moving.
    const before = {
      startDate: ymd(new Date(start.getTime() - days * 24 * 3600 * 1000)),
      endDate: ymd(new Date(start.getTime() - 24 * 3600 * 1000)),
    };

    const [totals, queries, pages, byDay, pairs, previous] = await Promise.all([
      query({ rowLimit: 1 }),
      query({ dimensions: ["query"], rowLimit: 1000 }),
      query({ dimensions: ["page"], rowLimit: 100 }),
      query({ dimensions: ["date"], rowLimit: 500 }),
      query({ dimensions: ["query", "page"], rowLimit: 5000 }),
      query({ ...before, dimensions: ["query"], rowLimit: 1000 }),
    ]);

    const t = totals.rows?.[0];
    return {
      ok: true,
      site,
      ...base,
      totals: { clicks: t?.clicks ?? 0, impressions: t?.impressions ?? 0, ctr: t?.ctr ?? 0, position: t?.position ?? 0 },
      queries: toRows(queries.rows),
      opportunities: findOpportunities(
        toRows(queries.rows),
        (pairs.rows ?? []).map((r) => ({
          query: r.keys?.[0] ?? "",
          page: pathOf(r.keys?.[1] ?? ""),
          impressions: r.impressions,
          position: r.position,
        })),
        toRows(previous.rows),
        20,
        { updates: PAGE_UPDATES, startDate: base.startDate, days },
        skippedCities
      ),
      pages: toRows(pages.rows, true),
      byDay: (byDay.rows ?? []).map((r) => ({ day: r.keys?.[0] ?? "", clicks: r.clicks, impressions: r.impressions })),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === "NOT_CONFIGURED") return { ok: false, reason: "not_configured" };
    if (message === "NO_PROPERTY") return { ok: false, reason: "no_property" };
    if (message === "RECONNECT") {
      cachedToken = null;
      return { ok: false, reason: "reconnect" };
    }
    return { ok: false, reason: "error", message };
  }
}

// People who looked the business up by name, either one.
const OUR_NAMES = "valley ?turf ?rev|golden ?turf";

export type SearchHistory = {
  shown: { day: string; count: number }[];
  clicks: { day: string; count: number }[];
  byName: { day: string; count: number }[];
  // The last day Google has finished counting.
  lastDay: string;
};

// Day by day since startDate. null when Google isn't connected or doesn't
// answer.
export async function loadSearchHistory(startDate: string): Promise<SearchHistory | null> {
  try {
    const site = await siteUrl();
    const lastDay = ymd(new Date(Date.now() - 3 * 24 * 3600 * 1000));
    const path = `/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
    const query = (body: object) =>
      google<{ rows?: Row[] }>(path, {
        method: "POST",
        body: JSON.stringify({ startDate, endDate: lastDay, dimensions: ["date"], rowLimit: 1000, ...body }),
      });
    const [all, named] = await Promise.all([
      query({}),
      query({
        dimensionFilterGroups: [
          { filters: [{ dimension: "query", operator: "includingRegex", expression: OUR_NAMES }] },
        ],
      }),
    ]);
    const days = (rows: Row[] | undefined, pick: "clicks" | "impressions") =>
      (rows ?? []).map((r) => ({ day: r.keys?.[0] ?? "", count: r[pick] }));
    return {
      shown: days(all.rows, "impressions"),
      clicks: days(all.rows, "clicks"),
      byName: days(named.rows, "impressions"),
      lastDay,
    };
  } catch (error) {
    console.error("Search history failed:", error instanceof Error ? error.message : error);
    return null;
  }
}
