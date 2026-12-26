"use client";

import { useState } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import type { PlaceName } from "@/lib/mapRankings";
import { compareReviews, searchCompanies, unwatchCompany, watchCompany } from "./actions";

const LOST = "Lost the connection. Try again.";

const stars = (p: PlaceName) => (p.reviews ? `${p.rating?.toFixed(1) ?? "-"} stars, ` : "");
const reviews = (p: PlaceName) => (p.reviews ? p.reviews.toLocaleString("en-US") : "No reviews yet");

export default function ReviewRace({ ourId, rivals, watched }: { ourId: string; rivals: string[]; watched: string[] | null }) {
  const [places, setPlaces] = useState<PlaceName[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [found, setFound] = useState<PlaceName[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run<T>(work: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError(null);
    const result = await work().catch(() => null);
    setBusy(false);
    if (result === null) setError(LOST);
    return result;
  }

  async function compare() {
    const result = await run(() => compareReviews(rivals));
    if (!result) return;
    if (result.length > 0) setPlaces(result);
    else setError("Google didn't answer. Try again in a minute.");
  }

  async function search() {
    const result = await run(() => searchCompanies(draft));
    if (!result) return;
    setFound(result.found);
    setError(result.error);
  }

  async function add(place: PlaceName) {
    const result = await run(() => watchCompany(place.placeId, draft));
    if (!result) return;
    if (result.error) return setError(result.error);
    setPlaces((prev) => [...(prev ?? []).filter((p) => p.placeId !== place.placeId), place]);
    setFound([]);
    setDraft("");
  }

  async function remove(placeId: string) {
    const result = await run(() => unwatchCompany(placeId));
    if (!result) return;
    if (result.error) return setError(result.error);
    setPlaces((prev) => (prev ?? []).filter((p) => p.placeId !== placeId));
  }

  const list = [...(places ?? [])].sort((a, b) => (b.reviews ?? 0) - (a.reviews ?? 0));
  const most = Math.max(1, ...list.map((p) => p.reviews ?? 0));
  const ours = list.find((p) => p.placeId === ourId);
  const next = ours && [...list].reverse().find((p) => (p.reviews ?? 0) > (ours.reviews ?? 0));

  return (
    <Card title="Google reviews, you and who you're up against" icon="star">
      {!places ? (
        <div className="text-center">
          <button type="button" disabled={busy} onClick={compare} className={buttonClass("secondary")}>
            {busy ? "Looking" : "Compare now"}
          </button>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {list.map((p) => (
              <li key={p.placeId} className="text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={p.placeId === ourId ? "font-bold text-green-700" : "font-semibold"}>
                    {p.placeId === ourId || !p.url ? (
                      p.name
                    ) : (
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {p.name}
                      </a>
                    )}
                    {editing && watched?.includes(p.placeId) && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Remove ${p.name}`}
                        onClick={() => remove(p.placeId)}
                        className="ml-1 rounded-full px-2 py-1 font-bold text-red-700 hover:bg-red-50"
                      >
                        ×
                      </button>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-[#6b705c]">
                    {stars(p)}
                    <span className="font-bold text-[#174734]">{reviews(p)}</span>
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#f0ece2]">
                  <div
                    className={`h-2 rounded-full ${p.placeId === ourId ? "bg-green-700" : "bg-[#b9b4a4]"}`}
                    style={{ width: p.reviews ? `${Math.max(1, (p.reviews / most) * 100)}%` : 0 }}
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
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-[#9c9887]">Google Maps</p>
            <button type="button" onClick={() => setEditing((on) => !on)} className={buttonClass("ghost", "sm")}>
              {editing ? "Done" : "Add or remove companies"}
            </button>
          </div>
          {editing && (
            <form
              className="mt-2 flex max-w-md gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void search();
              }}
            >
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={80}
                placeholder="Company name"
                aria-label="Company name"
                className="min-w-0 flex-1 rounded-xl border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37]"
              />
              <button type="submit" disabled={busy || !draft.trim()} className={buttonClass("primary", "sm")}>
                {busy ? "Looking" : "Find"}
              </button>
            </form>
          )}
          {editing && found.length > 0 && (
            <ul className="mt-3 max-w-md divide-y divide-[#ece8dc]">
              {found.map((p) => (
                <li key={p.placeId} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <span className="font-semibold">{p.name}</span>{" "}
                    <span className="text-[#6b705c]">
                      {stars(p)}
                      {reviews(p)}
                    </span>
                  </span>
                  <button type="button" disabled={busy} onClick={() => add(p)} className={buttonClass("secondary", "sm")}>
                    Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="mt-2 text-center text-sm font-semibold text-red-700">{error}</p>}
    </Card>
  );
}
