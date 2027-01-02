export const dynamic = "force-dynamic";
export const revalidate = 0;
// A scan runs from this page's actions and takes up to half a minute.
export const maxDuration = 120;

// Map Rankings (Ryan, 2026-12-26): where the business comes up on Google
// Maps when someone searches from each dot. Website & Speed covers the
// regular Google results; this is the map ones, which depend on where the
// person is standing. Must be a Google map, by Google's rules.
import Link from "@/app/components/Link";
import { Card, EmptyState, PageHeader, PageShell, StatTile, buttonClass } from "@/app/components/ui";
import SeoLinks from "../SeoLinks";
import { formatDateOnly } from "@/lib/format";
import { listRankPhrases, listScans, loadScan, mapRankingsReady, ourPlaceId } from "@/lib/mapRankings";
import {
  AREAS,
  averageSpot,
  byCity,
  compareScans,
  direction,
  formatSpot,
  isAreaKey,
  leaders,
  onePerDay,
  percent,
  type AreaKey,
  type Comparison,
} from "@/lib/mapRankingsLogic";
import { phoenixDayOf } from "@/lib/phoenixDate";
import RankMap from "./RankMap";
import { PagePicker, ScanNow, Searches } from "./ScanControls";
import TrendLine from "./TrendLine";

const day = (iso: string) => formatDateOnly(phoenixDayOf(iso));

function href(to: { phrase: string; area: AreaKey; scan?: string; vs?: string }): string {
  const query = new URLSearchParams({ phrase: to.phrase, area: to.area });
  if (to.scan) query.set("scan", to.scan);
  if (to.vs) query.set("vs", to.vs);
  return `/reports/map-rankings?${query.toString()}`;
}

function points(change: number): string {
  if (change === 0) return "No change";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} points`;
}

const VERDICT = {
  better: { words: "Getting better", mark: "▲", color: "text-green-700" },
  worse: { words: "Getting worse", mark: "▼", color: "text-red-700" },
  same: { words: "Holding steady", mark: "", color: "text-[#174734]" },
} as const;

function Verdict({ comparison, since }: { comparison: Comparison; since: string }) {
  const { words, mark, color } = VERDICT[direction(comparison.average)];
  return (
    <div className="text-center">
      <p className={`text-2xl font-bold ${color}`}>
        {mark} {words}
      </p>
      <p className="mt-1 text-sm text-[#6b705c]">
        {comparison.average === 0
          ? `Same average spot as ${since}`
          : `${comparison.average > 0 ? "Up" : "Down"} ${Math.abs(comparison.average)} spots on average since ${since}`}
      </p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        {[
          ["Dots up", comparison.up, "text-green-700"],
          ["Same", comparison.same, "text-[#174734]"],
          ["Dots down", comparison.down, "text-red-700"],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-xl bg-[#faf9f4] p-2">
            <dt className="text-xs text-[#6b705c]">{label}</dt>
            <dd className={`text-lg font-bold tabular-nums ${tone}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Moved({ change }: { change: number | null }) {
  if (change === null) return <span className="text-[#9c9887]">-</span>;
  const rounded = Number(change.toFixed(1));
  const { color } = VERDICT[direction(rounded)];
  return (
    <span className={`font-semibold ${color}`}>
      {rounded === 0 ? "Same" : `${rounded > 0 ? "▲" : "▼"} ${Math.abs(rounded)}`}
    </span>
  );
}

export default async function MapRankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ phrase?: string; area?: string; scan?: string; vs?: string }>;
}) {
  const params = await searchParams;
  const phrases = await listRankPhrases();

  if (!phrases || !mapRankingsReady()) {
    return (
      <PageShell>
        <PageHeader kicker="Marketing" title="Map Rankings" actions={<SeoLinks on="Map Rankings" />} />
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
  const all = await listScans(phrases);
  const scansOf = (p: string, a: AreaKey) =>
    onePerDay(all.filter((s) => s.phrase === p && s.area === a), phoenixDayOf);

  const scans = scansOf(phrase, area);
  const index = Math.max(0, scans.findIndex((s) => s.id === params.scan));
  // Compare with the scan before this one, or the very first.
  const last = scans[index + 1] ?? null;
  const first = index < scans.length - 1 ? scans[scans.length - 1] : null;
  const vsFirst = params.vs === "first" && first !== null;
  const against = vsFirst ? first : last;

  const [scan, earlier] = await Promise.all([
    scans[index] ? loadScan(scans[index].id) : null,
    against ? loadScan(against.id) : null,
  ]);
  const comparison = scan && earlier ? compareScans(scan.points, earlier.points) : null;
  const since = earlier ? day(earlier.scannedAt) : "";
  const ourId = ourPlaceId();
  const here = { phrase, area, scan: index > 0 ? scan?.id : undefined, vs: vsFirst ? "first" : undefined };

  const everything = phrases.flatMap((p) =>
    (Object.keys(AREAS) as AreaKey[]).map((a) => {
      const list = scansOf(p, a).map(averageSpot);
      return {
        phrase: p,
        area: a,
        now: list[0] ?? null,
        sinceLast: list.length > 1 ? list[1] - list[0] : null,
        sinceFirst: list.length > 1 ? list[list.length - 1] - list[0] : null,
      };
    })
  );

  return (
    <PageShell>
      <PageHeader kicker="Marketing" title="Map Rankings" actions={
          <>
            <SeoLinks on="Map Rankings" />
            <ScanNow phrases={phrases} />
          </>
        } />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <Searches phrases={phrases} current={phrase} area={area} />
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(AREAS) as AreaKey[]).map((key) => (
            <Link key={key} href={href({ phrase, area: key })} className={buttonClass(key === area ? "primary" : "secondary", "sm")}>
              {AREAS[key].label}
            </Link>
          ))}
        </div>
      </div>

      {scan ? (
        <>
          {scans.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <PagePicker
                label="Scan"
                value={scan.id}
                choices={scans.map((s) => ({ value: s.id, label: day(s.scannedAt) }))}
                hrefs={scans.map((s) => href({ ...here, scan: s.id }))}
              />
              {last && first && last.id !== first.id && (
                <PagePicker
                  label="Compared with"
                  value={vsFirst ? "first" : "last"}
                  choices={[
                    { value: "last", label: `The one before, ${day(last.scannedAt)}` },
                    { value: "first", label: `Your first, ${day(first.scannedAt)}` },
                  ]}
                  hrefs={[href({ ...here, vs: undefined }), href({ ...here, vs: "first" })]}
                />
              )}
            </div>
          )}

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              center
              label="In the top 3"
              value={`${percent(scan.top3, scan.total)}%`}
              tone={scan.top3 * 2 >= scan.total ? "good" : "neutral"}
              icon="target"
              hint={comparison ? points(comparison.top3) : "of the map"}
            />
            <StatTile
              center
              label="In the first 20"
              value={`${percent(scan.found, scan.total)}%`}
              icon="search"
              hint={comparison ? points(comparison.found) : "of the map"}
            />
            <StatTile center label="Average spot" value={formatSpot(averageSpot(scan))} icon="trending-up" hint="1 is best" />
            <StatTile center label="Scanned" value={day(scan.scannedAt)} icon="calendar-days" hint="Repeats every month" />
          </section>

          <Card title="Better or worse" icon="trending-up">
            <div className={comparison ? "grid items-center gap-6 lg:grid-cols-3" : ""}>
              {comparison && <Verdict comparison={comparison} since={since} />}
              <div className="lg:col-span-2">
                <TrendLine
                  current={scan.id}
                  points={[...scans].reverse().map((s) => ({
                    id: s.id,
                    label: day(s.scannedAt),
                    time: new Date(s.scannedAt).getTime(),
                    spot: averageSpot(s),
                    top3: percent(s.top3, s.total),
                    href: href({ ...here, scan: s.id }),
                  }))}
                />
              </div>
            </div>
          </Card>

          <RankMap
            key={scan.id}
            mapsKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""}
            points={scan.points}
            cities={byCity(scan.points)}
            leaders={leaders(scan.points, ourId)}
            ourId={ourId}
            total={scan.total}
            spacingMiles={AREAS[area].spacingMiles}
            comparison={comparison}
            since={since}
          />

          <Card title="All searches" icon="list-checks" padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-[#faf9f4] text-xs uppercase tracking-[0.06em] text-[#6b705c]">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-semibold">Search</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Map</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Average spot</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Since last scan</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Since first scan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ece2]">
                  {everything.map((row) => (
                    <tr key={`${row.phrase}-${row.area}`} className={row.phrase === phrase && row.area === area ? "bg-[#faf4e3]" : ""}>
                      <td className="px-5 py-2.5">
                        <Link href={href({ phrase: row.phrase, area: row.area })} className="font-semibold hover:underline">
                          {row.phrase}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">{AREAS[row.area].label}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">{row.now === null ? "-" : formatSpot(row.now)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <Moved change={row.sinceLast} />
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">
                        <Moved change={row.sinceFirst} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <EmptyState icon="map" title="No scan yet" body="Click Scan now to see where you come up on Google Maps." />
      )}
    </PageShell>
  );
}
