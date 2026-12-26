"use client";

import { useState, useTransition } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import type { PlaceName } from "@/lib/mapRankings";
import { compareReviews } from "./actions";

export default function ReviewRace({ rivals }: { rivals: string[] }) {
  const [places, setPlaces] = useState<(PlaceName & { us: boolean })[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  if (rivals.length === 0) return null;

  const load = () =>
    startTransition(async () => {
      setFailed(false);
      const result = await compareReviews(rivals).catch(() => null);
      if (result && result.places.length > 0) setPlaces(result.places);
      else setFailed(true);
    });

  const most = Math.max(1, ...(places ?? []).map((p) => p.reviews ?? 0));
  const ours = places?.find((p) => p.us);
  const next = ours && [...places!].reverse().find((p) => (p.reviews ?? 0) > (ours.reviews ?? 0));

  return (
    <Card title="Google reviews, you and who you're up against" icon="star">
      {!places ? (
        <div className="text-center">
          <button type="button" disabled={isPending} onClick={load} className={buttonClass("secondary")}>
            {isPending ? "Looking" : "Compare now"}
          </button>
          {failed && <p className="mt-2 text-sm font-semibold text-red-700">Google didn&apos;t answer. Try again in a minute.</p>}
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {places.map((p) => (
              <li key={p.placeId} className="text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={p.us ? "font-bold text-green-700" : "font-semibold"}>
                    {p.us || !p.url ? (
                      p.name
                    ) : (
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {p.name}
                      </a>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-[#6b705c]">
                    {p.rating?.toFixed(1) ?? "-"} stars, <span className="font-bold text-[#174734]">{(p.reviews ?? 0).toLocaleString("en-US")}</span>
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#f0ece2]">
                  <div
                    className={`h-2 rounded-full ${p.us ? "bg-green-700" : "bg-[#b9b4a4]"}`}
                    style={{ width: `${Math.max(1, ((p.reviews ?? 0) / most) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          {next && ours && (
            <p className="mt-4 text-center text-sm font-semibold">
              {((next.reviews ?? 0) - (ours.reviews ?? 0) + 1).toLocaleString("en-US")} more reviews to pass {next.name}
            </p>
          )}
          <p className="mt-3 text-xs text-[#9c9887]">Google Maps</p>
        </>
      )}
    </Card>
  );
}
