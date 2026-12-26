export const dynamic = "force-dynamic";
export const revalidate = 0;
// A scan runs from this page's actions and takes up to half a minute.
export const maxDuration = 120;

// Map Rankings (Ryan, 2026-12-26): where the business comes up on Google
// Maps when someone searches from each dot. Website & Speed covers the
// regular Google results; this is the map ones, which depend on where the
// person is standing. Must be a Google map, by Google's rules.
import Link from "@/app/components/Link";
import { EmptyState, PageHeader, PageShell, StatTile, buttonClass } from "@/app/components/ui";
import { formatDateOnly } from "@/lib/format";
import { listRankPhrases, listScans, loadScan, mapRankingsReady, ourPlaceId } from "@/lib/mapRankings";
import { AREAS, byCity, isAreaKey, leaders, percent, type AreaKey } from "@/lib/mapRankingsLogic";
import { phoenixDayOf } from "@/lib/phoenixDate";
import RankMap from "./RankMap";
import { ScanDate, ScanNow, Searches } from "./ScanControls";

const day = (iso: string) => formatDateOnly(phoenixDayOf(iso));

function change(now: number, before: number | null, unit: string): string | undefined {
  if (before === null) return undefined;
  const diff = Number((now - before).toFixed(1));
  if (diff === 0) return "Same as last scan";
  return `${diff > 0 ? "Up" : "Down"} ${Math.abs(diff)}${unit} from last scan`;
}

export default async function MapRankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ phrase?: string; area?: string; scan?: string }>;
}) {
  const params = await searchParams;
  const phrases = await listRankPhrases();

  if (!phrases || !mapRankingsReady()) {
    return (
      <PageShell>
        <PageHeader kicker="Reports" title="Map Rankings" />
        <EmptyState
          icon="map"
          title="One setup step left"
          body={
            !phrases
              ? "Run migration 163 in Supabase, then reload this page."
              : "Add GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID in Vercel, then redeploy."
          }
        />
      </PageShell>
    );
  }

  const area: AreaKey = isAreaKey(params.area) ? params.area : "near";
  const phrase = phrases.includes(params.phrase ?? "") ? params.phrase! : phrases[0] ?? "";
  const scans = phrase ? await listScans(phrase, area) : [];
  const index = Math.max(0, scans.findIndex((s) => s.id === params.scan));
  const scan = scans[index] ? await loadScan(scans[index].id) : null;
  const before = scans[index + 1] ?? null;
  const ourId = ourPlaceId();

  return (
    <PageShell>
      <PageHeader kicker="Reports" title="Map Rankings" actions={<ScanNow phrases={phrases} />} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <Searches phrases={phrases} current={phrase} area={area} />
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(AREAS) as AreaKey[]).map((key) => (
            <Link
              key={key}
              href={`/reports/map-rankings?${new URLSearchParams({ phrase, area: key }).toString()}`}
              className={buttonClass(key === area ? "primary" : "secondary", "sm")}
            >
              {AREAS[key].label}
            </Link>
          ))}
          {scan && (
            <ScanDate
              scans={scans.map((s) => ({ id: s.id, label: day(s.scannedAt) }))}
              current={scan.id}
              phrase={phrase}
              area={area}
            />
          )}
        </div>
      </div>

      {scan ? (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              center
              label="In the top 3"
              value={`${percent(scan.top3, scan.total)}%`}
              tone={scan.top3 * 2 >= scan.total ? "good" : "neutral"}
              icon="target"
              hint={change(percent(scan.top3, scan.total), before && percent(before.top3, before.total), " points") ?? "of the map"}
            />
            <StatTile
              center
              label="In the first 20"
              value={`${percent(scan.found, scan.total)}%`}
              icon="search"
              hint={change(percent(scan.found, scan.total), before && percent(before.found, before.total), " points") ?? "of the map"}
            />
            <StatTile
              center
              label="Average spot"
              value={scan.averageRank ?? "-"}
              icon="trending-up"
              hint={before?.averageRank ? `${before.averageRank} last scan` : "1 is best"}
            />
            <StatTile center label="Scanned" value={day(scan.scannedAt)} icon="calendar-days" hint="Repeats every month" />
          </section>

          <RankMap
            key={scan.id}
            mapsKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""}
            points={scan.points}
            cities={byCity(scan.points)}
            leaders={leaders(scan.points, ourId)}
            ourId={ourId}
            total={scan.total}
            spacingMiles={AREAS[area].spacingMiles}
          />
        </>
      ) : (
        <EmptyState icon="map" title="No scan yet" body="Click Scan now to see where you come up on Google Maps." />
      )}
    </PageShell>
  );
}
