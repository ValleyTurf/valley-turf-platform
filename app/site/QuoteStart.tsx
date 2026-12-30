"use client";

// The first two questions of the quote form, on the homepage itself. Most
// visitors land here and leave after one page (Ryan, 2026-12-29). The
// answers are filled in on the full form (app/request-quote).
import { useState } from "react";
import { trackSiteEvent } from "@/lib/siteTrackClient";
import { TURF_SIZE_RANGES } from "@/lib/servicePricing";

const FIELD =
  "mt-1 block h-12 w-full rounded-xl border border-[#d8d3c6] bg-white px-3 text-base text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/30";

export default function QuoteStart() {
  const [size, setSize] = useState("");
  const [zip, setZip] = useState("");

  return (
    <form
      action="/request-quote"
      method="get"
      onSubmit={() => trackSiteEvent("quote_cta_click", "homepage start")}
      className="mt-8 max-w-xl rounded-2xl bg-white p-4 text-[#174734] shadow-2xl sm:p-5"
    >
      <p className="text-lg font-black">Get your free quote</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_120px_auto] sm:items-end">
        <label className="text-sm font-semibold text-[#6b705c]">
          How big is your turf?
          <select name="size" value={size} onChange={(event) => setSize(event.target.value)} className={FIELD}>
            <option value="">Pick a size</option>
            <option value="Not sure">Not sure</option>
            {TURF_SIZE_RANGES.map((range) => (
              <option key={range} value={range}>
                {range} sq ft
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-[#6b705c]">
          Zip code
          <input
            name="zip"
            value={zip}
            onChange={(event) => setZip(event.target.value.replace(/\D/g, "").slice(0, 5))}
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="85142"
            className={FIELD}
          />
        </label>
        <button
          type="submit"
          className="rounded-xl bg-[#f1c343] h-12 px-6 text-base font-black text-[#123e31] shadow transition hover:bg-[#ffd45a]"
        >
          Next →
        </button>
      </div>
    </form>
  );
}
