"use client";

// Average spot over time, one point per scan. Up on the chart is better,
// so number 1 is at the top. Tap a point to open that scan's map.
import { useState } from "react";
import Link from "@/app/components/Link";
import { formatSpot } from "@/lib/mapRankingsLogic";

export type TrendPoint = { id: string; label: string; time: number; spot: number; top3: number; href: string };

const LINE = "#174734";

export default function TrendLine({ points, current }: { points: TrendPoint[]; current: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) {
    return <p className="flex h-full items-center justify-center py-8 text-center text-sm text-[#6b705c]">One scan so far. The line starts with your next one.</p>;
  }

  const spots = points.map((p) => p.spot);
  // At least 4 spots tall, so a tiny wiggle doesn't look like a cliff.
  const middle = (Math.min(...spots) + Math.max(...spots)) / 2;
  const half = Math.max(2, (Math.max(...spots) - Math.min(...spots)) / 2 + 0.7);
  const best = Math.max(1, Math.floor(Math.min(middle - half, 17)));
  const worst = Math.min(21, Math.ceil(Math.max(middle + half, 5)));

  const start = points[0].time;
  const span = Math.max(1, points[points.length - 1].time - start);
  const x = (p: TrendPoint) => ((p.time - start) / span) * 100;
  const y = (spot: number) => ((spot - best) / (worst - best)) * 100;
  const ticks = [best, Math.round((best + worst) / 2), worst];
  const shown = active === null ? null : points[active];

  return (
    <div>
      <div className="relative ml-8 mr-10 mt-7 h-40" onMouseLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-[#ece8dc]" style={{ top: `${y(t)}%` }}>
            <span className="absolute -left-8 -top-2 w-6 text-right text-[11px] tabular-nums text-[#6b705c]">{t > 20 ? "20+" : t}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <polyline
            points={points.map((p) => `${x(p)},${y(p.spot)}`).join(" ")}
            fill="none"
            stroke={LINE}
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map((p, i) => (
          <Link
            key={p.id}
            href={p.href}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            aria-label={`${p.label}: average spot ${formatSpot(p.spot)}, top 3 on ${p.top3}% of the map`}
            className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
            style={{ left: `${x(p)}%`, top: `${y(p.spot)}%` }}
          >
            <span
              className="rounded-full border-2 border-white"
              style={{ backgroundColor: p.id === current ? "#d4af37" : LINE, width: p.id === current ? 14 : 11, height: p.id === current ? 14 : 11 }}
            />
          </Link>
        ))}
        <span
          className="absolute -right-10 w-8 -translate-y-1/2 text-sm font-bold tabular-nums"
          style={{ top: `${y(spots[spots.length - 1])}%` }}
        >
          {formatSpot(spots[spots.length - 1])}
        </span>
        {shown && (
          <div
            className="pointer-events-none absolute z-10 w-max -translate-x-1/2 -translate-y-full rounded-lg bg-[#174734] px-3 py-1.5 text-xs text-white shadow-lg"
            style={{ left: `${Math.min(85, Math.max(15, x(shown)))}%`, top: `calc(${y(shown.spot)}% - 12px)` }}
          >
            <span className="font-bold">{formatSpot(shown.spot)}</span> on {shown.label}
            <span className="block text-white/80">Top 3 on {shown.top3}% of the map</span>
          </div>
        )}
      </div>
      <div className="ml-8 mr-10 mt-2 flex justify-between text-[11px] text-[#6b705c]">
        <span>{points[0].label}</span>
        <span>Higher is better</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}
