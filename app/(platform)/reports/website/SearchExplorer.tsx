"use client";

// Google search explorer for Website & Speed (Ryan, 2026-12-22): every
// search and every page from Search Console, with a filter box, city
// quick-filters (Queen Creek and San Tan Valley first), sortable columns,
// "show all", and a By city view that adds up each service-area city.
import { useMemo, useState, useTransition } from "react";
import { SERVICE_AREAS } from "@/app/site/serviceAreas";
import type { SearchRow } from "@/lib/searchConsole";
import type { Opportunity } from "@/lib/searchOpportunitiesLogic";
import { Badge } from "@/app/components/ui";
import { formatDateOnly } from "@/lib/format";
import { setCitySkipped } from "./actions";

type Tab = "wins" | "searches" | "pages" | "cities";
type SortKey = "impressions" | "clicks" | "ctr" | "position";

const PAGE_SIZE = 15;

// Closest cities first, then the rest of the service areas.
const NEAR_FIRST = ["queen-creek", "san-tan-valley", "gilbert", "mesa", "chandler", "apache-junction", "florence"];
const CITIES = [
  ...NEAR_FIRST.map((slug) => SERVICE_AREAS.find((a) => a.slug === slug)).filter((a): a is (typeof SERVICE_AREAS)[number] => !!a),
  ...SERVICE_AREAS.filter((a) => !NEAR_FIRST.includes(a.slug)),
];

function matchesCity(row: SearchRow, city: { name: string; slug: string }): boolean {
  const key = row.key.toLowerCase();
  return key.includes(city.name.toLowerCase()) || key.includes(city.slug);
}

function sum(rows: SearchRow[]): SearchRow & { count: number } {
  const impressions = rows.reduce((t, r) => t + r.impressions, 0);
  const clicks = rows.reduce((t, r) => t + r.clicks, 0);
  // Position weighted by how often each row was shown.
  const position = impressions ? rows.reduce((t, r) => t + r.position * r.impressions, 0) / impressions : 0;
  return { key: "", impressions, clicks, ctr: impressions ? clicks / impressions : 0, position, count: rows.length };
}

function Th({
  label,
  sortKey,
  sort,
  setSort,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; desc: boolean };
  setSort: (s: { key: SortKey; desc: boolean }) => void;
}) {
  const active = sort.key === sortKey;
  return (
    <th className="px-3 py-2 text-right font-semibold">
      <button
        type="button"
        onClick={() => setSort({ key: sortKey, desc: active ? !sort.desc : sortKey !== "position" })}
        className={`uppercase tracking-[0.06em] ${active ? "text-[#174734]" : "hover:text-[#174734]"}`}
      >
        {label}
        {active ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
}

const KIND: Record<Opportunity["kind"], { label: string; tone: "good" | "info" | "warn" | "neutral" }> = {
  "page-one": { label: "Page 1", tone: "good" },
  "page-two": { label: "Page 2", tone: "info" },
  "wrong-page": { label: "Wrong page showing", tone: "warn" },
  "no-city-page": { label: "No page for this city", tone: "warn" },
  "far-back": { label: "Far back", tone: "neutral" },
};

// Lower is better on Google, so a smaller number now means moving up.
function Movement({ now, before }: { now: number; before: number | null }) {
  if (before === null) return <span className="text-xs text-[#6b705c]">New</span>;
  const change = before - now;
  if (Math.abs(change) < 1) return <span className="text-xs text-[#6b705c]">Steady</span>;
  return (
    <span className={`text-xs font-semibold ${change > 0 ? "text-green-700" : "text-red-600"}`}>
      {change > 0 ? "Up" : "Down"} {Math.round(Math.abs(change))} from {before.toFixed(0)}
    </span>
  );
}

const cityName = (slug: string) => SERVICE_AREAS.find((a) => a.slug === slug)?.name ?? slug;

function Wins({ rows, skippedCities }: { rows: Opportunity[]; skippedCities: string[] }) {
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const skip = (slug: string, skipped: boolean) =>
    startSaving(async () => {
      try {
        setError((await setCitySkipped(slug, skipped)).error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });

  return (
    <>
      {error && <p className="px-5 pt-4 text-sm font-semibold text-red-700">{error}</p>}
      {rows.length === 0 && (
        <p className="p-5 text-sm text-[#6b705c]">Nothing stands out for these dates yet. Try 90 days.</p>
      )}
    <ul className="divide-y divide-[#f0ece2]">
      {rows.map((o) => (
        <li key={o.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{o.search}</span>
              {o.updated ? (
                <Badge tone="good">Updated {formatDateOnly(o.updated.on)}</Badge>
              ) : (
                <Badge tone={KIND[o.kind].tone}>{KIND[o.kind].label}</Badge>
              )}
              {o.variants > 0 && <span className="text-xs text-[#6b705c]">+{o.variants} similar</span>}
            </p>
            <p className="mt-1 text-sm text-[#3f4536]">
              {o.updated
                ? `Nothing to do. Waiting on Google: these numbers include days from before the update until ${formatDateOnly(o.updated.clearOn)}.`
                : o.todo}
            </p>
            {o.page && (
              <a
                href={`https://valleyturfrevival.com${o.page}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block break-all font-mono text-xs text-[#9c7a20] hover:underline"
              >
                {o.page}
              </a>
            )}
            {o.citySlug && (
              <button
                type="button"
                disabled={saving}
                onClick={() => skip(o.citySlug as string, true)}
                className="mt-1.5 text-xs font-semibold text-[#9c7a20] underline hover:text-[#174734] disabled:opacity-50"
              >
                Not interested in {cityName(o.citySlug)}
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-baseline gap-4 sm:block sm:text-right">
            <p className="font-bold tabular-nums">Position {o.position.toFixed(0)}</p>
            <Movement now={o.position} before={o.previousPosition} />
            <p className="text-xs tabular-nums text-[#6b705c]">
              Shown {o.shown.toLocaleString("en-US")}, {o.clicks} click{o.clicks === 1 ? "" : "s"}
            </p>
          </div>
        </li>
      ))}
    </ul>
      {skippedCities.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#f0ece2] px-5 py-3.5 text-xs text-[#6b705c]">
          <span>Not interested in:</span>
          {skippedCities.map((slug) => (
            <button
              key={slug}
              type="button"
              disabled={saving}
              onClick={() => skip(slug, false)}
              title={`Suggest ${cityName(slug)} again`}
              className="rounded-full border border-[#e3ded1] px-2.5 py-0.5 font-semibold hover:border-[#174734] hover:text-[#174734] disabled:opacity-50"
            >
              {cityName(slug)} ×
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export default function SearchExplorer({
  queries,
  pages,
  opportunities,
  skippedCities,
}: {
  queries: SearchRow[];
  pages: SearchRow[];
  opportunities: Opportunity[];
  skippedCities: string[];
}) {
  const [tab, setTab] = useState<Tab>("wins");
  const [filter, setFilter] = useState("");
  const [city, setCity] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "impressions", desc: true });

  const cityRows = useMemo(
    () =>
      CITIES.map((c) => {
        const q = sum(queries.filter((r) => matchesCity(r, c)));
        const p = sum(pages.filter((r) => matchesCity(r, c)));
        return { city: c, searches: q, pages: p };
      }),
    [queries, pages]
  );

  const rows = useMemo(() => {
    const source = tab === "pages" ? pages : queries;
    const needle = filter.trim().toLowerCase();
    const selectedCity = city ? CITIES.find((c) => c.slug === city) : null;
    const filtered = source.filter(
      (r) => (!needle || r.key.toLowerCase().includes(needle)) && (!selectedCity || matchesCity(r, selectedCity))
    );
    return [...filtered].sort((a, b) => (sort.desc ? b[sort.key] - a[sort.key] : a[sort.key] - b[sort.key]));
  }, [tab, pages, queries, filter, city, sort]);

  const shown = showAll ? rows : rows.slice(0, PAGE_SIZE);
  const tabClass = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-semibold transition ${
      active ? "bg-[#174734] text-white" : "border border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]"
    }`;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
      <div className="space-y-3 border-b border-[#f0ece2] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={tabClass(tab === "wins")} onClick={() => setTab("wins")}>
            Easiest wins ({opportunities.length})
          </button>
          <button type="button" className={tabClass(tab === "searches")} onClick={() => { setTab("searches"); setShowAll(false); }}>
            What people searched ({queries.length})
          </button>
          <button type="button" className={tabClass(tab === "pages")} onClick={() => { setTab("pages"); setShowAll(false); }}>
            Pages they reached ({pages.length})
          </button>
          <button type="button" className={tabClass(tab === "cities")} onClick={() => setTab("cities")}>
            By city
          </button>
        </div>

        {(tab === "searches" || tab === "pages") && (
          <>
            <input
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setShowAll(false);
              }}
              placeholder={tab === "pages" ? "Filter pages, e.g. queen-creek" : "Filter searches, e.g. turf cleaning"}
              className="w-full rounded-xl border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {CITIES.filter((c) => c.hasPage).map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => {
                    setCity(city === c.slug ? null : c.slug);
                    setShowAll(false);
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                    city === c.slug
                      ? "bg-[#9c7a20] text-white"
                      : "border border-[#e3ded1] bg-white text-[#9c7a20] hover:border-[#9c7a20]"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {tab === "wins" ? (
        <Wins rows={opportunities} skippedCities={skippedCities} />
      ) : tab === "cities" ? (
        <table className="w-full text-sm">
          <thead className="bg-[#faf9f4] text-left text-xs uppercase tracking-[0.06em] text-[#6b705c]">
            <tr>
              <th className="px-5 py-2 font-semibold">City</th>
              <th className="px-3 py-2 text-right font-semibold">Searches naming it</th>
              <th className="px-3 py-2 text-right font-semibold">Clicks</th>
              <th className="px-3 py-2 text-right font-semibold">City page shown</th>
              <th className="px-3 py-2 text-right font-semibold">City page clicks</th>
              <th className="px-5 py-2 text-right font-semibold">Position</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0ece2]">
            {cityRows
              .filter((r) => r.city.hasPage || r.searches.impressions > 0)
              .map((r) => (
                <tr key={r.city.slug} className={NEAR_FIRST.slice(0, 2).includes(r.city.slug) ? "bg-[#fdf8ea]" : ""}>
                  <td className="px-5 py-2 font-semibold">{r.city.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.searches.impressions.toLocaleString("en-US")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.searches.clicks}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.pages.impressions.toLocaleString("en-US")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.pages.clicks}</td>
                  <td className="px-5 py-2 text-right tabular-nums">
                    {r.pages.impressions ? r.pages.position.toFixed(1) : r.searches.impressions ? r.searches.position.toFixed(1) : "-"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : rows.length === 0 ? (
        <p className="p-5 text-sm text-[#6b705c]">Nothing matches. Google hides searches that only a few people made.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-[#faf9f4] text-left text-xs text-[#6b705c]">
            <tr>
              <th className="px-5 py-2 font-semibold uppercase tracking-[0.06em]">{tab === "pages" ? "Page" : "Search"}</th>
              <Th label="Shown" sortKey="impressions" sort={sort} setSort={setSort} />
              <Th label="Clicks" sortKey="clicks" sort={sort} setSort={setSort} />
              <Th label="Rate" sortKey="ctr" sort={sort} setSort={setSort} />
              <th className="px-5 py-2 text-right font-semibold">
                <button
                  type="button"
                  onClick={() => setSort({ key: "position", desc: sort.key === "position" ? !sort.desc : false })}
                  className={`uppercase tracking-[0.06em] ${sort.key === "position" ? "text-[#174734]" : "hover:text-[#174734]"}`}
                >
                  Position{sort.key === "position" ? (sort.desc ? " ↓" : " ↑") : ""}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0ece2]">
            {shown.map((row) => (
              <tr key={row.key}>
                <td className="max-w-0 truncate px-5 py-2" title={row.key}>{row.key}</td>
                <td className="px-3 py-2 text-right tabular-nums">{row.impressions.toLocaleString("en-US")}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{row.clicks.toLocaleString("en-US")}</td>
                <td className="px-3 py-2 text-right tabular-nums">{(row.ctr * 100).toFixed(1)}%</td>
                <td className="px-5 py-2 text-right tabular-nums">{row.position.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {(tab === "searches" || tab === "pages") && rows.length > PAGE_SIZE && (
        <div className="border-t border-[#f0ece2] p-3 text-center">
          <button type="button" onClick={() => setShowAll(!showAll)} className="text-sm font-bold text-[#9c7a20] hover:underline">
            {showAll ? "Show fewer" : `Show all ${rows.length}`}
          </button>
        </div>
      )}
    </section>
  );
}
