// Loads the numbers for How We're Showing Up. Everything here is either
// our own data or Search Console's (which keeps 16 months), so there's
// nothing extra to save.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { leaders } from "@/lib/mapRankingsLogic";
import { listRankPhrases, listScans, listWatched, loadScan, ourPlaceId } from "@/lib/mapRankings";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { loadSearchHistory } from "@/lib/searchConsole";
import { addDays, byMonth, compareWindows, firstDay, lastMonths, mapTrend, pickRivals, type Compared, type DayCount, type MapTrend, type MonthValue } from "@/lib/showingUpLogic";
import { supabaseServer } from "@/lib/supabase-server";

const MONTHS = 12;

export type Gauge = Compared & { months: MonthValue[] };

export type ShowingUp = {
  maps: MapTrend | null;
  shown: Gauge | null;
  clicks: Gauge | null;
  byName: Gauge | null;
  leads: Gauge | null;
  happy: Gauge | null;
  // Place ids for the review comparison: the ones Ryan picked, then
  // whoever is most often in the top 3.
  rivals: string[];
  watched: string[] | null;
  ourId: string;
};

function perDay(rows: { created_at: string }[]): DayCount[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const day = phoenixDayOf(row.created_at);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count }));
}

export async function loadShowingUp(): Promise<ShowingUp> {
  const today = phoenixToday();
  const months = lastMonths(today, MONTHS);
  // Today isn't over, so the four weeks end yesterday.
  const yesterday = addDays(today, -1);
  const since = `${months[0]}-01T00:00:00-07:00`;

  const gauge = (days: DayCount[], lastDay: string, trackedSince = firstDay(days)): Gauge => {
    const compared = compareWindows(days, lastDay, trackedSince);
    // Google's last finished day is a few days back, so it shows up here later.
    const behind = Math.round((Date.parse(today) - Date.parse(lastDay)) / 86_400_000);
    return {
      ...compared,
      comparableOn: compared.comparableOn && addDays(compared.comparableOn, behind),
      months: byMonth(days, months),
    };
  };

  const loadMaps = async () => {
    const phrases = (await listRankPhrases()) ?? [];
    const scans = await listScans(phrases);
    if (scans.length === 0) return { trend: null, rivals: [] as string[] };
    // The newest scan of each search and map says who the rivals are.
    const newest = new Map<string, string>();
    for (const s of scans) {
      const key = `${s.phrase}|${s.area}`;
      if (!newest.has(key)) newest.set(key, s.id);
    }
    const full = await Promise.all([...newest.values()].map(loadScan));
    const ourId = ourPlaceId();
    return {
      trend: mapTrend(scans, months, phoenixDayOf),
      rivals: leaders(full.flatMap((s) => s?.points ?? []), ourId, 8).map((l) => l.placeId),
    };
  };

  const [maps, watched, search, leads, happy] = await Promise.all([
    loadMaps().catch(() => ({ trend: null, rivals: [] as string[] })),
    listWatched(),
    loadSearchHistory(`${months[0]}-01`),
    fetchAllRows<{ created_at: string }>((from, to) =>
      supabaseServer.from("leads").select("created_at").gte("created_at", since).order("id").range(from, to)
    ),
    fetchAllRows<{ created_at: string }>((from, to) =>
      supabaseServer
        .from("invoice_ratings")
        .select("created_at")
        .eq("routed_to_google", true)
        .gte("created_at", since)
        .order("id")
        .range(from, to)
    ),
  ]);

  // Being shown comes first, so it says when Google started counting.
  const googleSince = search ? firstDay(search.shown) : null;

  return {
    maps: maps.trend,
    shown: search ? gauge(search.shown, search.lastDay, googleSince) : null,
    clicks: search ? gauge(search.clicks, search.lastDay, googleSince) : null,
    byName: search ? gauge(search.byName, search.lastDay, googleSince) : null,
    leads: leads.error ? null : gauge(perDay(leads.data), yesterday),
    happy: happy.error ? null : gauge(perDay(happy.data), yesterday),
    rivals: pickRivals(watched ?? [], maps.rivals),
    watched,
    ourId: ourPlaceId(),
  };
}
