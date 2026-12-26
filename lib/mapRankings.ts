// Scans Google Maps rankings from a grid of spots (lib/mapRankingsLogic.ts)
// and saves them (migration 163).
//
// Uses Places API (New) Text Search with only ids asked for, which Google
// doesn't charge for. Asking for anything else (names, ratings) makes the
// same call a paid one, so names are looked up separately, five at a time,
// when someone taps for them. Google's rules: only place ids may be kept,
// and results on a map must be on a Google map.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import {
  AREAS,
  DEEPEST,
  gridPoints,
  isAreaKey,
  MAX_PHRASES,
  scanIsDue,
  summarize,
  toRankPoint,
  type AreaKey,
  type LatLng,
  type RankPoint,
} from "@/lib/mapRankingsLogic";

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const DETAILS_URL = "https://places.googleapis.com/v1/places/";
// How far around a dot Google should think the person is.
const NEARBY_METERS = 3000;
// Google allows 600 searches a minute by default; this stays under it.
const START_EVERY_MS = 115;
// More than this many unanswered dots and the scan isn't worth keeping.
const MAX_FAILED_SHARE = 0.1;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function mapRankingsReady(): boolean {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY && process.env.GOOGLE_PLACE_ID);
}

export function ourPlaceId(): string {
  return process.env.GOOGLE_PLACE_ID ?? "";
}

class SearchFailed extends Error {
  constructor(
    message: string,
    readonly canRetry: boolean
  ) {
    super(message);
  }
}

async function searchFrom(phrase: string, lat: number, lng: number): Promise<string[]> {
  const response = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!,
      "X-Goog-FieldMask": "places.id",
    },
    body: JSON.stringify({
      textQuery: phrase,
      languageCode: "en",
      regionCode: "US",
      pageSize: DEEPEST,
      // We have no storefront, and neither do most turf cleaners. Without
      // this Google leaves every one of us out.
      includePureServiceAreaBusinesses: true,
      locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: NEARBY_METERS } },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  }).catch((error) => {
    throw new SearchFailed(error instanceof Error ? error.message : String(error), true);
  });

  const data = (await response.json().catch(() => ({}))) as {
    places?: { id?: string }[];
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new SearchFailed(
      data.error?.message ?? `Google answered ${response.status}`,
      response.status === 429 || response.status >= 500
    );
  }
  return (data.places ?? []).map((p) => p.id ?? "").filter(Boolean);
}

export async function runMapScan(phrase: string, area: AreaKey): Promise<{ id: string }> {
  if (!mapRankingsReady()) throw new Error("The Google Places key isn't set up in Vercel.");
  const ourId = ourPlaceId();
  const grid = gridPoints(area);
  let stop: string | null = null;

  const scanOne = async (point: LatLng): Promise<RankPoint> => {
    for (let attempt = 0; attempt < 3 && !stop; attempt++) {
      try {
        return toRankPoint(point, await searchFrom(phrase, point.lat, point.lng), ourId);
      } catch (error) {
        if (!(error instanceof SearchFailed) || !error.canRetry) {
          stop = error instanceof Error ? error.message : String(error);
          break;
        }
        await wait(1500 * (attempt + 1));
      }
    }
    return { ...point, rank: null, top: [], failed: true };
  };

  // Started one after another, a moment apart. A refused key fails for
  // every dot, so that ends it early.
  const started: Promise<RankPoint>[] = [];
  for (const point of grid) {
    if (stop) break;
    started.push(scanOne(point));
    await wait(START_EVERY_MS);
  }
  const points = await Promise.all(started);

  if (stop) throw new Error(`Google said: ${stop}`);
  const failed = points.filter((p) => p.failed).length;
  if (failed > points.length * MAX_FAILED_SHARE) {
    throw new Error(`Google didn't answer for ${failed} of ${points.length} spots. Try again in a few minutes.`);
  }

  const summary = summarize(points);
  const { data, error } = await supabaseServer
    .from("map_rank_scans")
    .insert({
      phrase,
      area,
      points,
      total: summary.total,
      top3: summary.top3,
      found: summary.found,
      average_rank: summary.averageRank,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Couldn't save the scan: ${error.message}`);
  return { id: data.id as string };
}

// null = migration 163 hasn't been run.
export async function listRankPhrases(): Promise<string[] | null> {
  const { data, error } = await supabaseServer.from("map_rank_phrases").select("phrase").order("created_at").order("phrase");
  if (error) return null;
  return (data ?? []).map((row) => row.phrase as string).slice(0, MAX_PHRASES);
}

export type ScanSummary = {
  id: string;
  scannedAt: string;
  total: number;
  top3: number;
  found: number;
  averageRank: number | null;
};

export type ScanFull = ScanSummary & { points: RankPoint[] };

type ScanRow = {
  id: string;
  scanned_at: string;
  total: number;
  top3: number;
  found: number;
  average_rank: number | string | null;
  points?: RankPoint[];
};

const SUMMARY_COLUMNS = "id, scanned_at, total, top3, found, average_rank";

function toSummary(row: ScanRow): ScanSummary {
  return {
    id: row.id,
    scannedAt: row.scanned_at,
    total: row.total,
    top3: row.top3,
    found: row.found,
    averageRank: row.average_rank === null ? null : Number(row.average_rank),
  };
}

// Every scan of these searches, newest first, without the dots. At one a
// week for six searches on two maps this reaches back well over a year.
export async function listScans(phrases: string[]): Promise<(ScanSummary & { phrase: string; area: string })[]> {
  if (phrases.length === 0) return [];
  const { data, error } = await supabaseServer
    .from("map_rank_scans")
    .select(`${SUMMARY_COLUMNS}, phrase, area`)
    .in("phrase", phrases)
    .order("scanned_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as (ScanRow & { phrase: string; area: string })[]).map((row) => ({
    ...toSummary(row),
    phrase: row.phrase,
    area: row.area,
  }));
}

export async function loadScan(id: string): Promise<ScanFull | null> {
  const { data, error } = await supabaseServer
    .from("map_rank_scans")
    .select(`${SUMMARY_COLUMNS}, points`)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as ScanRow;
  return { ...toSummary(row), points: row.points ?? [] };
}

export type PlaceName = { placeId: string; name: string; rating: number | null; reviews: number | null; url: string | null };

// Names for a handful of competitors, straight from Google each time (its
// rules don't allow saving them).
export async function lookUpPlaces(placeIds: string[]): Promise<PlaceName[]> {
  const found = await Promise.all(
    placeIds.map(async (placeId): Promise<PlaceName | null> => {
      try {
        const response = await fetch(`${DETAILS_URL}${encodeURIComponent(placeId)}`, {
          headers: {
            "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!,
            "X-Goog-FieldMask": "displayName,rating,userRatingCount,googleMapsUri",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return null;
        const data = (await response.json()) as {
          displayName?: { text?: string };
          rating?: number;
          userRatingCount?: number;
          googleMapsUri?: string;
        };
        return {
          placeId,
          name: data.displayName?.text ?? "Unnamed business",
          rating: data.rating ?? null,
          reviews: data.userRatingCount ?? null,
          url: data.googleMapsUri ?? null,
        };
      } catch {
        return null;
      }
    })
  );
  return found.filter((p): p is PlaceName => p !== null);
}

// Competitors always in the review comparison (migration 165). null until
// that's been run.
export async function listWatched(): Promise<string[] | null> {
  const { data, error } = await supabaseServer.from("watched_companies").select("place_id").order("created_at");
  if (error) return null;
  return (data as { place_id: string }[]).map((row) => row.place_id);
}

// The closest matches to a company name around Queen Creek. The search is
// free; each match shown is one paid-type lookup, so only a few.
export async function findCompanies(name: string): Promise<PlaceName[]> {
  const ids = await searchFrom(name, 33.2487, -111.6343);
  return lookUpPlaces(ids.filter((id) => id !== ourPlaceId()).slice(0, 3));
}

// The weekly job: scans whichever maps are about a month old.
export async function runDueScans(now: Date = new Date()): Promise<{ scanned: number; errors: string[] }> {
  if (!mapRankingsReady()) return { scanned: 0, errors: [] };
  const phrases = (await listRankPhrases()) ?? [];
  const past = await listScans(phrases);
  let scanned = 0;
  const errors: string[] = [];
  for (const phrase of phrases) {
    for (const area of Object.keys(AREAS).filter(isAreaKey)) {
      const latest = past.find((s) => s.phrase === phrase && s.area === area);
      if (!scanIsDue(latest?.scannedAt ?? null, now)) continue;
      try {
        await runMapScan(phrase, area);
        scanned++;
      } catch (error) {
        errors.push(`${phrase} (${area}): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  if (errors.length > 0 && scanned === 0) throw new Error(errors[0]);
  return { scanned, errors };
}
