"use client";

// The count buttons, the map and the By Area table, which all follow the same
// two choices: which kinds of dot to show, and which zip code or city.
import { useMemo, useRef, useState } from "react";
import { buttonClass } from "@/app/components/ui";
import {
  areaKey,
  buildAreaRows,
  countKinds,
  customerTotal,
  MAP_KINDS,
  type AreaDot,
  type AreaMode,
  type AreaSort,
  type KindCounts,
  type MapKind,
} from "@/lib/mapAreas";
import type { MapCustomer, MapDoorHanger } from "./page";
import MapLoader from "./MapLoader";

const FIRST_ROWS = 15;
const ROW =
  "grid w-full items-center gap-1.5 border-t border-[#eee9dc] px-2.5 py-2.5 text-right text-[13px] tabular-nums grid-cols-[1.3fr_repeat(5,.6fr)] sm:gap-2.5 sm:px-4 sm:text-sm sm:grid-cols-[1.7fr_repeat(4,.8fr)_1fr_.8fr_.8fr]";
const CHIP = "rounded-full border px-3 py-1.5 text-xs font-bold transition";
const CHIP_ON = "border-[#174734] bg-[#174734] text-white";
const CHIP_OFF = "border-[#d8d3c6] bg-white hover:border-[#d4af37]";

// On a phone the last two columns don't fit.
const wideOnly = (kind: MapKind) => (kind === "lead" ? "hidden sm:block" : "");

export default function CustomerMap({ customers, doorHangers }: { customers: MapCustomer[]; doorHangers: MapDoorHanger[] }) {
  // Nothing picked means everything shows.
  const [picked, setPicked] = useState<MapKind[]>([]);
  const [mode, setMode] = useState<AreaMode>("zip");
  const [area, setArea] = useState<{ key: string; label: string } | null>(null);
  const [sort, setSort] = useState<AreaSort>("current");
  const [allRows, setAllRows] = useState(false);
  const mapBox = useRef<HTMLDivElement>(null);

  const dots = useMemo<AreaDot[]>(
    () => [
      ...customers.map(({ tier, zip, city }) => ({ kind: tier, zip, city })),
      ...doorHangers.map(({ status, zip, city }) => ({ kind: status, zip, city })),
    ],
    [customers, doorHangers],
  );
  const totals = useMemo(() => countKinds(dots), [dots]);
  const rows = useMemo(() => buildAreaRows(dots, mode, sort), [dots, mode, sort]);

  const shows = (kind: MapKind) => picked.length === 0 || picked.includes(kind);
  const onMap = dots.filter((dot) => shows(dot.kind) && (!area || areaKey(dot, mode) === area.key)).length;

  const pickMode = (next: AreaMode) => {
    setMode(next);
    setArea(null);
    setAllRows(false);
  };

  const heading = (key: AreaSort, label: string, className = "") => (
    <button
      key={key}
      type="button"
      onClick={() => setSort(key)}
      className={`font-bold uppercase hover:text-[#174734] ${key === "area" ? "text-left" : "text-right"} ${sort === key ? "text-[#174734]" : ""} ${className}`}
    >
      {label}
      {sort === key && key !== "area" && " \u2193"}
    </button>
  );

  const cells = (counts: KindCounts, plain = false) =>
    MAP_KINDS.map(({ key }) => (
      <span key={key} className={`${wideOnly(key)} ${plain || picked.length === 0 ? "" : picked.includes(key) ? "font-bold" : "text-[#b9b7aa]"}`}>
        {counts[key].toLocaleString() === "0" ? "-" : counts[key].toLocaleString()}
      </span>
    ));

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {MAP_KINDS.map(({ key, label, color }) => {
          const on = picked.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked(on ? picked.filter((kind) => kind !== key) : [...picked, key])}
              className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-bold transition ${on ? CHIP_ON : CHIP_OFF} ${picked.length > 0 && !on ? "opacity-55" : ""}`}
            >
              <span className="h-[11px] w-[11px] shrink-0 rounded-full" style={{ background: color }} />
              {label} <span className="tabular-nums">{totals[key].toLocaleString()}</span>
            </button>
          );
        })}
        {(picked.length > 0 || area) && (
          <button
            type="button"
            onClick={() => {
              setPicked([]);
              setArea(null);
            }}
            className={buttonClass("secondary", "sm")}
          >
            Show All
          </button>
        )}
      </div>

      {/* isolate keeps the map's own layers from covering the menu */}
      <div
        ref={mapBox}
        className="relative isolate mt-3 h-[380px] scroll-mt-4 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm sm:h-[560px]"
      >
        <MapLoader customers={customers} doorHangers={doorHangers} picked={picked} mode={mode} area={area?.key ?? null} />
        <p className="pointer-events-none absolute bottom-3.5 left-3.5 z-[999] rounded-xl bg-white px-3 py-2 text-[13px] shadow-md">
          <b>{onMap.toLocaleString()}</b> on the map
          {area && (
            <>
              {" "}
              in <b>{area.label}</b>
            </>
          )}
        </p>
      </div>

      <section className="mt-4 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 px-4 py-3.5">
          <h2 className="text-[17px] font-bold">By Area</h2>
          <button
            type="button"
            aria-pressed={mode === "zip"}
            onClick={() => pickMode("zip")}
            className={`${CHIP} ${mode === "zip" ? CHIP_ON : CHIP_OFF}`}
          >
            Zip Codes
          </button>
          <button
            type="button"
            aria-pressed={mode === "city"}
            onClick={() => pickMode("city")}
            className={`${CHIP} ${mode === "city" ? CHIP_ON : CHIP_OFF}`}
          >
            Cities
          </button>
        </div>

        <div className={`${ROW} bg-[#f7f6f1] !py-2 !text-[10px] text-[#6b705c] sm:!text-[11px] sm:tracking-[0.06em]`}>
          {heading("area", mode === "zip" ? "Zip Code" : "City")}
          {MAP_KINDS.map(({ key, label }) => heading(key, label, wideOnly(key)))}
          {heading("customers", "Customers", "hidden sm:block")}
        </div>

        {(allRows ? rows : rows.slice(0, FIRST_ROWS)).map((row) => {
          const on = area?.key === row.key;
          return (
            <button
              key={row.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setArea(on ? null : { key: row.key, label: row.label });
                // A row far down the table is below the map: bring it back up.
                if (!on) mapBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              className={`${ROW} ${on ? "bg-[#f1f6f2]" : "hover:bg-[#fbfaf6]"}`}
            >
              <span className="min-w-0 text-left">
                <b>{row.label}</b> {row.note && <span className="block text-[13px] text-[#6b705c] sm:inline">{row.note}</span>}
              </span>
              {cells(row.counts)}
              <span className="hidden sm:block">{row.customers.toLocaleString()}</span>
            </button>
          );
        })}

        {rows.length > FIRST_ROWS && (
          <button
            type="button"
            onClick={() => setAllRows(!allRows)}
            className="w-full border-t border-[#eee9dc] px-4 py-2.5 text-center text-sm font-bold hover:bg-[#fbfaf6]"
          >
            {allRows ? "Show Fewer" : `Show All ${rows.length} ${mode === "zip" ? "Zip Codes" : "Cities"}`}
          </button>
        )}

        <div className={`${ROW} bg-[#f7f6f1] font-bold`}>
          <span className="text-left">Total</span>
          {cells(totals, true)}
          <span className="hidden sm:block">{customerTotal(totals).toLocaleString()}</span>
        </div>
      </section>
    </>
  );
}
