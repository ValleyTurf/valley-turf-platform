"use client";

// Satellite map where you click around the turf to outline it. Several
// areas can be added (front, back, side) and cut-outs subtracted (patio,
// pool). The math lives in lib/turfMeasureLogic.ts; this file is the map
// and buttons. Uses Google's Maps JavaScript API (key restricted to this
// site); no other map library.
import Link from "@/app/components/Link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { polygonAreaSqFt, rangeForSqFt, totalSqFt, type LatLng } from "@/lib/turfMeasureLogic";
import { saveMeasurement } from "./actions";

type MapsEvent = { latLng: { lat(): number; lng(): number } | null };

type MapInstance = {
  setCenter(position: LatLng): void;
  addListener(name: "click", handler: (event: MapsEvent) => void): unknown;
};

type PolygonInstance = { setMap(map: MapInstance | null): void };

type MapsApi = {
  Map: new (
    element: HTMLElement,
    options: Record<string, unknown>
  ) => MapInstance;
  Polygon: new (options: Record<string, unknown>) => PolygonInstance;
  Geocoder: new () => {
    geocode(
      request: { address: string },
      callback: (
        results: Array<{ geometry: { location: { lat(): number; lng(): number } } }> | null,
        status: string
      ) => void
    ): void;
  };
};

declare global {
  interface Window {
    google?: { maps?: MapsApi };
  }
}

type Area = { id: number; points: LatLng[]; cutOut: boolean };

const FIELD = "rounded-xl border border-[#174734] px-4 py-2 text-sm font-bold transition hover:bg-white disabled:opacity-50";

function loadMaps(key: string): Promise<MapsApi> {
  return new Promise((resolve, reject) => {
    if (window.google?.maps?.Map) {
      resolve(window.google.maps);
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
    script.async = true;
    script.onload = () => {
      const maps = window.google?.maps;
      if (maps?.Map) resolve(maps);
      else reject(new Error("Google Maps did not load."));
    };
    script.onerror = () => reject(new Error("Could not load Google Maps. Check the API key."));
    document.head.appendChild(script);
  });
}

export default function MeasureClient(props: {
  mapsKey: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  leadId: string | null;
  customerId: string | null;
  quoteHref: string;
}) {
  const mapElement = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const mapsRef = useRef<MapsApi | null>(null);
  const overlays = useRef<PolygonInstance[]>([]);
  const nextId = useRef(1);
  const activeRef = useRef<number | null>(null);

  const [areas, setAreas] = useState<Area[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>("Loading the map...");
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Keep the click handler's view of "which area is active" current.
  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);

  function startArea(cutOut: boolean) {
    const id = nextId.current;
    nextId.current += 1;
    setAreas((prev) => [...prev, { id, points: [], cutOut }]);
    setActiveId(id);
    setSaved(null);
  }

  useEffect(() => {
    let cancelled = false;

    loadMaps(props.mapsKey)
      .then((maps) => {
        if (cancelled || !mapElement.current) return;
        mapsRef.current = maps;

        const start = (center: LatLng) => {
          const map = new maps.Map(mapElement.current as HTMLElement, {
            center,
            zoom: 20,
            mapTypeId: "satellite",
            tilt: 0,
            fullscreenControl: true,
            streetViewControl: false,
            mapTypeControl: false,
            rotateControl: false,
            gestureHandling: "greedy",
          });

          mapRef.current = map;
          map.addListener("click", (event) => {
            const latLng = event.latLng;
            const id = activeRef.current;
            if (!latLng || id === null) return;

            const point = { lat: latLng.lat(), lng: latLng.lng() };
            setAreas((prev) =>
              prev.map((area) => (area.id === id ? { ...area, points: [...area.points, point] } : area))
            );
            setSaved(null);
          });

          setStatus(null);
        };

        if (props.lat !== null && props.lng !== null) {
          start({ lat: props.lat, lng: props.lng });
        } else if (props.address) {
          new maps.Geocoder().geocode({ address: props.address }, (results, geocodeStatus) => {
            if (cancelled) return;
            const location = results?.[0]?.geometry.location;

            if (geocodeStatus === "OK" && location) {
              start({ lat: location.lat(), lng: location.lng() });
            } else {
              setError("Could not find that address on the map.");
              setStatus(null);
            }
          });
        } else {
          setError("No address to show. Open this page from a lead or customer.");
          setStatus(null);
        }
      })
      .catch((loadError: Error) => {
        if (!cancelled) {
          setError(loadError.message);
          setStatus(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [props.mapsKey, props.address, props.lat, props.lng]);

  // Redraw the outlines whenever the points change.
  useEffect(() => {
    const maps = mapsRef.current;
    const map = mapRef.current;
    if (!maps || !map) return;

    for (const overlay of overlays.current) overlay.setMap(null);

    overlays.current = areas
      .filter((area) => area.points.length > 0)
      .map((area) => {
        const color = area.cutOut ? "#d97706" : "#16a34a";
        return new maps.Polygon({
          map,
          paths: area.points,
          strokeColor: color,
          strokeWeight: 2,
          fillColor: color,
          fillOpacity: area.id === activeId ? 0.3 : 0.2,
          clickable: false,
        });
      });
  }, [areas, activeId, status]);

  const total = useMemo(() => totalSqFt(areas), [areas]);
  const range = total > 0 ? rangeForSqFt(total) : null;
  const canSave = total > 0 && (props.leadId || props.customerId);

  function undoPoint() {
    if (activeId === null) return;
    setAreas((prev) => prev.map((a) => (a.id === activeId ? { ...a, points: a.points.slice(0, -1) } : a)));
    setSaved(null);
  }

  function removeArea(id: number) {
    setAreas((prev) => prev.filter((a) => a.id !== id));
    if (activeId === id) setActiveId(null);
    setSaved(null);
  }

  function handleSave() {
    setError(null);

    startTransition(async () => {
      const result = await saveMeasurement({ leadId: props.leadId, customerId: props.customerId, sqft: total });

      if (result.error) setError(result.error);
      else setSaved(`Saved ${total.toLocaleString()} sq ft (${result.range} range).`);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => startArea(false)} className={FIELD}>
          + Add turf area
        </button>
        <button type="button" onClick={() => startArea(true)} className={FIELD}>
          + Add cut-out (patio, pool)
        </button>
        <button type="button" onClick={undoPoint} disabled={activeId === null} className={FIELD}>
          Undo last point
        </button>
        <button
          type="button"
          onClick={() => {
            setAreas([]);
            setActiveId(null);
            setSaved(null);
          }}
          disabled={areas.length === 0}
          className={FIELD}
        >
          Clear all
        </button>
      </div>

      <p className="text-sm text-[#6b705c]">
        {activeId === null
          ? "Tap Add turf area, then click each corner of the turf on the map. Add more areas for front, back and side yards."
          : "Click each corner of the area on the map. Corners can be anywhere around the edge, in order."}
      </p>

      <div className="relative">
        <div ref={mapElement} className="h-[60vh] min-h-[360px] w-full overflow-hidden rounded-2xl bg-[#e7e2d5]" />
        {status && (
          <p className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-[#6b705c]">
            {status}
          </p>
        )}
      </div>

      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

      <section className="rounded-2xl bg-white p-5 shadow">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Total turf</p>
            <p className="mt-1 text-3xl font-bold">{total.toLocaleString()} sq ft</p>
            <p className="mt-1 text-sm text-[#6b705c]">
              {range ? `Quote size range: ${range}` : "Outline the turf to see the size."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {canSave && (
              <button
                type="button"
                onClick={handleSave}
                disabled={isPending}
                className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#2E6B3F] disabled:opacity-60"
              >
                {isPending ? "Saving..." : props.leadId ? "Save to lead" : "Save to customer"}
              </button>
            )}
            {saved && (
              <Link href={props.quoteHref} className={FIELD}>
                Create quote
              </Link>
            )}
          </div>
        </div>

        {saved && <p className="mt-3 text-sm font-semibold text-[#2E6B3F]">{saved}</p>}

        {areas.length > 0 && (
          <ul className="mt-4 space-y-2 text-sm">
            {areas.map((area, index) => (
              <li key={area.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#f7f6f1] px-3 py-2">
                <button type="button" onClick={() => setActiveId(area.id)} className="text-left font-semibold">
                  {area.cutOut ? "Cut-out" : "Area"} {index + 1}
                  {activeId === area.id ? " (drawing)" : ""}
                </button>
                <span className="text-[#6b705c]">
                  {area.cutOut ? "-" : ""}
                  {Math.round(polygonAreaSqFt(area.points)).toLocaleString()} sq ft
                </span>
                <button type="button" onClick={() => removeArea(area.id)} className="text-xs font-bold text-red-600">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-[#6b705c]">
        Satellite photos can be a year or two old, and trees can hide edges. Treat this as an estimate and
        adjust the final quote if you see the yard in person.
      </p>
    </div>
  );
}
