"use client";

// The fifth box at the top: how long a first quote takes. Opens to close
// rates by speed, across the full width under the boxes.
import { useState } from "react";
import { Chevron, Tile } from "@/app/components/Cards";
import { formatDuration, type QuoteSpeedSummary } from "@/lib/quoteSpeedLogic";

const CELL = "border-t border-[#eee9dc] px-4 py-2 text-right first:text-left";

export default function QuoteSpeedTile({ speed, days }: { speed: QuoteSpeedSummary; days: number }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="col-span-2 rounded-2xl ring-[#d4af37] transition hover:ring-1 focus-visible:outline-none focus-visible:ring-2 xl:col-span-1"
      >
        <Tile
          label="Quote Speed"
          value={speed.medianMinutes === null ? "-" : formatDuration(speed.medianMinutes)}
          note={
            <span className="inline-flex items-center gap-1">
              {speed.medianMinutes === null ? `No quotes in ${days} days` : `${speed.within24hPercent}% within a day`}
              <Chevron className={open ? "rotate-180" : ""} />
            </span>
          }
        />
      </button>

      {open && (
        <div className="col-span-full overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="bg-[#f7f6f1] text-[11px] uppercase tracking-[0.06em] text-[#6b705c]">
                {["Time to first quote", "Quotes sent", "Accepted", "Close rate"].map((label) => (
                  <th key={label} className={`${CELL} border-t-0`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {speed.buckets.map((bucket) => (
                <tr key={bucket.key}>
                  <td className={CELL}>{bucket.label}</td>
                  <td className={CELL}>{bucket.quoted || "-"}</td>
                  <td className={CELL}>{bucket.accepted || "-"}</td>
                  <td className={`${CELL} font-bold`}>{bucket.closeRatePercent === null ? "-" : `${bucket.closeRatePercent}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-[#eee9dc] px-4 py-2 text-[13px] text-[#6b705c]">
            {speed.quotedCount} quoted in the last {days} days
            {speed.within1hPercent !== null && `, ${speed.within1hPercent}% within an hour`}
          </p>
        </div>
      )}
    </>
  );
}
