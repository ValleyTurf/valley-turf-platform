"use client";

// The numbered dots on a Google map, the dot you tapped, and who ranks
// ahead. If Google's map can't load, the same dots show as a plain grid.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import { loadGoogleMaps } from "@/lib/googleMapsBrowser";
import type { PlaceName } from "@/lib/mapRankings";
import { nearestCity, percent, rankBand, type Band, type CityRank, type Leader, type RankPoint } from "@/lib/mapRankingsLogic";
import { namePlaces } from "./actions";

type MarkerInstance = {
  setMap(map: unknown): void;
  setIcon(icon: unknown): void;
  setLabel(label: unknown): void;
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

const look = (p: RankPoint) => (p.failed ? NO_ANSWER : BAND[rankBand(p.rank)]);
const spot = (p: RankPoint) => (p.failed ? "?" : p.rank === null ? "20+" : String(p.rank));

function describe(p: RankPoint): string {
  const where = nearestCity(p) ?? "Here";
  if (p.failed) return `${where}: Google didn't answer`;
  return p.rank === null ? `${where}: not in the first 20` : `${where}: number ${p.rank}`;
}

function PlainGrid({ points, selected, onSelect }: { points: RankPoint[]; selected: number | null; onSelect: (i: number) => void }) {
  const lats = [...new Set(points.map((p) => p.lat))].sort((a, b) => b - a);
  const lngs = [...new Set(points.map((p) => p.lng))].sort((a, b) => a - b);
  return (
    <div className="grid h-full content-center gap-1 p-3" style={{ gridTemplateColumns: `repeat(${lngs.length}, minmax(0, 1fr))` }}>
      {points.map((p, i) => (
        <button
          key={i}
          type="button"
          title={describe(p)}
          aria-label={describe(p)}
          onClick={() => onSelect(i)}
          className={`mx-auto flex aspect-square w-full max-w-9 items-center justify-center rounded-full text-[11px] font-bold ${
            selected === i ? "ring-2 ring-[#174734] ring-offset-2" : ""
          }`}
          style={{
            gridRow: lats.indexOf(p.lat) + 1,
            gridColumn: lngs.indexOf(p.lng) + 1,
            backgroundColor: look(p).color,
            color: look(p).text,
          }}
        >
          {spot(p)}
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

export default function RankMap({
  mapsKey,
  points,
  cities,
  leaders,
  ourId,
  total,
  spacingMiles,
}: {
  mapsKey: string;
  points: RankPoint[];
  cities: CityRank[];
  leaders: Leader[];
  ourId: string;
  total: number;
  spacingMiles: number;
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
            title: describe(p),
            icon: icon(maps, p, false, BIGGEST_DOT),
            label: label(p, BIGGEST_DOT),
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

  // Size the dots and outline the tapped one.
  useEffect(() => {
    markers.current.forEach(({ marker, maps }, i) => {
      marker.setIcon(icon(maps, points[i], i === selected, radius));
      marker.setLabel(label(points[i], radius));
      marker.setZIndex(i === selected ? 1000 : 1);
    });
  }, [selected, points, mapState, radius]);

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
        <div className="relative h-[420px] overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm sm:h-[600px] lg:h-[720px]">
          {mapState === "plain" ? (
            <PlainGrid points={points} selected={selected} onSelect={setSelected} />
          ) : (
            <div ref={element} className="h-full w-full" />
          )}
          {mapState === "loading" && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-[#6b705c]">Loading the map</p>
          )}
        </div>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[#6b705c]">
          {Object.values(BAND).map((b) => (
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
                  <span className="block text-xs text-[#6b705c]">
                    {c.averageRank === null
                      ? "Not in the first 20"
                      : `Average spot ${c.averageRank}${c.found < c.total ? `, missing at ${c.total - c.found} of ${c.total}` : ""}`}
                  </span>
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

function label(p: RankPoint, radius: number) {
  const size = radius >= 12 ? 11 : radius >= 10 ? 9 : 8;
  return { text: spot(p), color: look(p).text, fontSize: `${size}px`, fontWeight: "700" };
}

function icon(maps: MapsApi, p: RankPoint, selected: boolean, radius: number) {
  return {
    path: maps.SymbolPath.CIRCLE,
    scale: selected ? radius + 3 : radius,
    fillColor: look(p).color,
    fillOpacity: 0.95,
    strokeColor: selected ? "#174734" : "#ffffff",
    strokeWeight: selected ? 4 : radius >= 10 ? 1.5 : 1,
  };
}
