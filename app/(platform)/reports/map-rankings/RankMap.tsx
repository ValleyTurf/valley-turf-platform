"use client";

// The numbered dots on a Google map, the dot you tapped, and who ranks
// ahead. If Google's map can't load, the same dots show as a plain grid.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import { loadGoogleMaps } from "@/lib/googleMapsBrowser";
import type { PlaceName } from "@/lib/mapRankings";
import {
  averageSpot,
  direction,
  formatSpot,
  nearestCity,
  percent,
  rankBand,
  type Band,
  type CityRank,
  type Comparison,
  type Leader,
  type RankPoint,
} from "@/lib/mapRankingsLogic";
import { namePlaces } from "./actions";

type MarkerInstance = {
  setMap(map: unknown): void;
  setIcon(icon: unknown): void;
  setLabel(label: unknown): void;
  setTitle(title: string): void;
  setZIndex(z: number): void;
  addListener(name: "click", handler: () => void): unknown;
};
type MapsApi = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => {
    fitBounds(bounds: unknown, padding?: number): void;
    getZoom(): number | undefined;
    addListener(name: "zoom_changed", handler: () => void): unknown;
  };
  Marker: new (options: Record<string, unknown>) => MarkerInstance;
  LatLngBounds: new () => { extend(point: { lat: number; lng: number }): unknown };
  SymbolPath: { CIRCLE: unknown };
};

const BAND: Record<Band, { color: string; text: string; label: string }> = {
  top: { color: "#15803d", text: "#ffffff", label: "1 to 3" },
  good: { color: "#a3c93a", text: "#1f2937", label: "4 to 6" },
  low: { color: "#f59e0b", text: "#1f2937", label: "7 to 10" },
  poor: { color: "#c0392b", text: "#ffffff", label: "11 or lower" },
};
const NO_ANSWER = { color: "#9ca3af", text: "#ffffff" };

type Shown = { color: string; text: string; words: string; title: string };

const CHANGE: { from: number; color: string; text: string; label: string }[] = [
  { from: 3, color: "#15803d", text: "#ffffff", label: "Up 3 or more" },
  { from: 1, color: "#a3c93a", text: "#1f2937", label: "Up 1 or 2" },
  { from: 0, color: "#d1d5db", text: "#1f2937", label: "Same" },
  { from: -2, color: "#f59e0b", text: "#1f2937", label: "Down 1 or 2" },
  { from: -Infinity, color: "#c0392b", text: "#ffffff", label: "Down 3 or more" },
];

function describe(p: RankPoint): string {
  const where = nearestCity(p) ?? "Here";
  if (p.failed) return `${where}: Google didn't answer`;
  return p.rank === null ? `${where}: not in the first 20` : `${where}: number ${p.rank}`;
}

function movement(change: number, was: number | null | undefined, since: string): string {
  const from = was === null ? "wasn't in the first 20" : `was ${was}`;
  if (change === 0) return `Same as ${since}`;
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} since ${since} (${from})`;
}

function asSpot(p: RankPoint): Shown {
  const { color, text } = p.failed ? NO_ANSWER : BAND[rankBand(p.rank)];
  return { color, text, words: p.failed ? "?" : p.rank === null ? "20+" : String(p.rank), title: describe(p) };
}

function asChange(p: RankPoint, change: number | null, was: number | null | undefined, since: string): Shown {
  if (change === null) return { ...NO_ANSWER, words: "?", title: `${describe(p)}, nothing to compare` };
  const { color, text } = CHANGE.find((c) => change >= c.from)!;
  return {
    color,
    text,
    words: change > 0 ? `+${change}` : change === 0 ? "=" : String(change),
    title: `${describe(p)}. ${movement(change, was, since)}`,
  };
}

function PlainGrid({ points, shown, selected, onSelect }: { points: RankPoint[]; shown: Shown[]; selected: number | null; onSelect: (i: number) => void }) {
  const lats = [...new Set(points.map((p) => p.lat))].sort((a, b) => b - a);
  const lngs = [...new Set(points.map((p) => p.lng))].sort((a, b) => a - b);
  return (
    <div className="grid h-full content-center gap-1 p-3" style={{ gridTemplateColumns: `repeat(${lngs.length}, minmax(0, 1fr))` }}>
      {points.map((p, i) => (
        <button
          key={i}
          type="button"
          title={shown[i].title}
          aria-label={shown[i].title}
          onClick={() => onSelect(i)}
          className={`mx-auto flex aspect-square w-full max-w-9 items-center justify-center rounded-full text-[11px] font-bold ${
            selected === i ? "ring-2 ring-[#174734] ring-offset-2" : ""
          }`}
          style={{
            gridRow: lats.indexOf(p.lat) + 1,
            gridColumn: lngs.indexOf(p.lng) + 1,
            backgroundColor: shown[i].color,
            color: shown[i].text,
          }}
        >
          {shown[i].words}
        </button>
      ))}
    </div>
  );
}

function Names({ ids, ourId, names }: { ids: string[]; ourId: string; names: Record<string, PlaceName> }) {
  return (
    <ol className="space-y-1.5 text-sm">
      {ids.map((id, i) => {
        const place = names[id];
        return (
          <li key={id} className="flex gap-2">
            <span className="w-4 shrink-0 text-right font-bold tabular-nums text-[#9c7a20]">{i + 1}</span>
            {id === ourId ? <span className="font-bold text-green-700">Valley Turf Revival</span> : <PlaceLine place={place} />}
          </li>
        );
      })}
    </ol>
  );
}

function PlaceLine({ place }: { place: PlaceName | undefined }) {
  if (!place) return <span className="text-[#9c9887]">Not listed anymore</span>;
  return (
    <span className="min-w-0">
      {place.url ? (
        <a href={place.url} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">
          {place.name}
        </a>
      ) : (
        <span className="font-semibold">{place.name}</span>
      )}
      <span className="block text-xs text-[#6b705c]">
        {place.reviews ? `${place.rating?.toFixed(1) ?? "-"} stars, ${place.reviews.toLocaleString("en-US")} reviews` : "No reviews"}
      </span>
    </span>
  );
}

function Moved({ change }: { change: number }) {
  const way = direction(change);
  const color = way === "better" ? "text-green-700" : way === "worse" ? "text-red-700" : "text-[#6b705c]";
  return (
    <span className={`block text-xs font-semibold ${color}`}>
      {change === 0 ? "No change" : `${change > 0 ? "▲ Up" : "▼ Down"} ${Math.abs(change)}`}
    </span>
  );
}

export default function RankMap({
  mapsKey,
  points,
  cities,
  leaders,
  ourId,
  total,
  spacingMiles,
  comparison,
  since,
}: {
  mapsKey: string;
  points: RankPoint[];
  cities: CityRank[];
  leaders: Leader[];
  ourId: string;
  total: number;
  spacingMiles: number;
  comparison: Comparison | null;
  since: string;
}) {
  const element = useRef<HTMLDivElement | null>(null);
  const markers = useRef<{ marker: MarkerInstance; maps: MapsApi }[]>([]);
  const [mapState, setMapState] = useState<"loading" | "ready" | "plain">(mapsKey ? "loading" : "plain");
  // Dot size in pixels, so neighbors never cover each other when the map is
  // zoomed out to fit.
  const [radius, setRadius] = useState(BIGGEST_DOT);
  const [selected, setSelected] = useState<number | null>(null);
  const [names, setNames] = useState<Record<string, PlaceName>>({});
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const [view, setView] = useState<"spot" | "change">("spot");
  const shown = useMemo(
    () =>
      points.map((p, i) =>
        view === "change" && comparison
          ? asChange(p, comparison.changes[i], comparison.before[i], since)
          : asSpot(p)
      ),
    [points, view, comparison, since]
  );

  useEffect(() => {
    if (!mapsKey) return;
    let cancelled = false;

    loadGoogleMaps<MapsApi>(mapsKey)
      .then((maps) => {
        if (cancelled || !element.current) return;
        const map = new maps.Map(element.current, {
          center: points[0],
          zoom: 10,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          // Fill the box instead of dropping to the next whole zoom level.
          isFractionalZoomEnabled: true,
          // One finger scrolls the page, two move the map.
          gestureHandling: "cooperative",
        });
        const bounds = new maps.LatLngBounds();
        for (const p of points) bounds.extend({ lat: p.lat, lng: p.lng });
        const fitDots = () => setRadius(dotRadius(map.getZoom(), points[0].lat, spacingMiles));
        map.addListener("zoom_changed", fitDots);
        map.fitBounds(bounds, 20);

        markers.current = points.map((p, i) => {
          const marker = new maps.Marker({
            map,
            position: { lat: p.lat, lng: p.lng },
            icon: icon(maps, asSpot(p), false, BIGGEST_DOT),
            label: label(asSpot(p), BIGGEST_DOT),
          });
          marker.addListener("click", () => setSelected(i));
          return { marker, maps };
        });
        setMapState("ready");
      })
      .catch(() => {
        if (!cancelled) setMapState("plain");
      });

    return () => {
      cancelled = true;
      for (const { marker } of markers.current) marker.setMap(null);
      markers.current = [];
    };
  }, [mapsKey, points, spacingMiles]);

  // Color and size the dots, and outline the tapped one.
  useEffect(() => {
    markers.current.forEach(({ marker, maps }, i) => {
      marker.setIcon(icon(maps, shown[i], i === selected, radius));
      marker.setLabel(label(shown[i], radius));
      marker.setTitle(shown[i].title);
      marker.setZIndex(i === selected ? 1000 : 1);
    });
  }, [selected, shown, mapState, radius]);

  const askFor = (ids: string[]) => {
    const missing = ids.filter((id) => id !== ourId && !asked.has(id));
    if (missing.length === 0) return;
    startTransition(async () => {
      const found = await namePlaces(missing).catch(() => []);
      setNames((prev) => ({ ...prev, ...Object.fromEntries(found.map((p) => [p.placeId, p])) }));
      // Only what was answered: a failed lookup can be tried again.
      if (found.length > 0) setAsked((prev) => new Set([...prev, ...missing]));
    });
  };

  const dot = selected === null ? null : points[selected];
  const leaderIds = useMemo(() => leaders.map((l) => l.placeId), [leaders]);
  const known = (ids: string[]) => ids.every((id) => id === ourId || asked.has(id));

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        {comparison && (
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => setView("spot")} className={buttonClass(view === "spot" ? "primary" : "secondary", "sm")}>
              Where you are
            </button>
            <button type="button" onClick={() => setView("change")} className={buttonClass(view === "change" ? "primary" : "secondary", "sm")}>
              Up or down
            </button>
          </div>
        )}
        <div className="relative h-[420px] overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm sm:h-[600px] lg:h-[720px]">
          {mapState === "plain" ? (
            <PlainGrid points={points} shown={shown} selected={selected} onSelect={setSelected} />
          ) : (
            <div ref={element} className="h-full w-full" />
          )}
          {mapState === "loading" && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-[#6b705c]">Loading the map</p>
          )}
        </div>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[#6b705c]">
          {(view === "change" ? CHANGE : Object.values(BAND)).map((b) => (
            <li key={b.label} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: b.color }} />
              {b.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-5">
        {dot && (
          <Card title={describe(dot)} icon="target">
            {selected !== null && comparison && comparison.changes[selected] !== null && (
              <p className="mb-3 text-sm font-semibold">
                {movement(comparison.changes[selected], comparison.before[selected], since)}
              </p>
            )}
            {dot.top.length === 0 ? (
              <p className="text-sm text-[#6b705c]">Google showed nobody here.</p>
            ) : known(dot.top) ? (
              <>
                <Names ids={dot.top} ourId={ourId} names={names} />
                <p className="mt-3 text-xs text-[#9c9887]">Google Maps</p>
              </>
            ) : (
              <button type="button" disabled={isPending} onClick={() => askFor(dot.top)} className={buttonClass("secondary", "sm")}>
                {isPending ? "Looking" : "Show the top 5 here"}
              </button>
            )}
          </Card>
        )}

        <Card title="By city" icon="map">
          <ul className="divide-y divide-[#f0ece2] text-sm">
            {cities.map((c) => (
              <li key={c.city} className="flex items-center justify-between gap-3 py-2">
                <span className="font-semibold">{c.city}</span>
                <span className="text-right">
                  <span className="font-bold tabular-nums">{percent(c.top3, c.total)}%</span>{" "}
                  <span className="text-xs text-[#6b705c]">top 3</span>
                  <span className="block text-xs text-[#6b705c]">Average spot {formatSpot(averageSpot(c))}</span>
                  {comparison && comparison.cities[c.city] !== undefined && <Moved change={comparison.cities[c.city]} />}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        {leaders.length > 0 && (
          <Card title="In the top 3 most often" icon="trending-up">
            {known(leaderIds) ? (
              <>
                <ul className="space-y-2.5 text-sm">
                  {leaders.map((l) => (
                    <li key={l.placeId} className="flex items-start justify-between gap-3">
                      <PlaceLine place={names[l.placeId]} />
                      <span className="shrink-0 font-bold tabular-nums">{percent(l.spots, total)}%</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-[#9c9887]">Google Maps</p>
              </>
            ) : (
              <button type="button" disabled={isPending} onClick={() => askFor(leaderIds)} className={buttonClass("secondary", "sm")}>
                {isPending ? "Looking" : "Show who"}
              </button>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

const BIGGEST_DOT = 13;
const SMALLEST_DOT = 7;

function dotRadius(zoom: number | undefined, lat: number, spacingMiles: number): number {
  if (zoom === undefined) return BIGGEST_DOT;
  const metersPerPixel = (156543 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  const gap = (spacingMiles * 1609) / metersPerPixel;
  return Math.round(Math.max(SMALLEST_DOT, Math.min(BIGGEST_DOT, gap * 0.46)));
}

function label(p: Shown, radius: number) {
  const size = radius >= 12 ? 11 : radius >= 10 ? 9 : 8;
  return { text: p.words, color: p.text, fontSize: `${size}px`, fontWeight: "700" };
}

function icon(maps: MapsApi, p: Shown, selected: boolean, radius: number) {
  return {
    path: maps.SymbolPath.CIRCLE,
    scale: selected ? radius + 3 : radius,
    fillColor: p.color,
    fillOpacity: 0.95,
    strokeColor: selected ? "#174734" : "#ffffff",
    strokeWeight: selected ? 4 : radius >= 10 ? 1.5 : 1,
  };
}
