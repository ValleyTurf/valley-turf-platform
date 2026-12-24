"use client";

// Phone layout for the Schedule's month view: instead of a seven-column
// grid you have to scroll sideways, every day is a card like the week view
// (same service colors, same daily $ total), in one continuous list. Scroll
// past the end of the month and the next month loads on its own; "Earlier"
// at the top loads the month before. Desktop keeps the month grid.
import Link from "@/app/components/Link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatCurrency } from "@/lib/format";
import AddJobModal from "@/app/components/AddJobModal";
import { loadScheduleMonth } from "./actions";
import type { ScheduleVisit } from "./types";
import { CircleCheckIcon } from "@/app/components/icons";

type LoadedMonth = { key: string; visits: ScheduleVisit[]; error: string | null };

// How many extra months can be loaded either way before the list stops
// growing, so a long scroll can't pile up unbounded data.
const MAX_EXTRA_MONTHS = 12;

function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1))
  );
}

function daysOfMonth(key: string): string[] {
  const [year, month] = key.split("-").map(Number);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${key}-${String(i + 1).padStart(2, "0")}`);
}

function weekdayShort(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
    new Date(`${dateStr}T00:00:00Z`)
  );
}

function sumPrices(visits: ScheduleVisit[]): number {
  return visits.reduce((sum, visit) => sum + (visit.visitPrice ?? 0), 0);
}

function groupByDate(visits: ScheduleVisit[]): Map<string, ScheduleVisit[]> {
  const map = new Map<string, ScheduleVisit[]>();
  for (const visit of visits) {
    if (!visit.dateStr) continue;
    const list = map.get(visit.dateStr) ?? [];
    list.push(visit);
    map.set(visit.dateStr, list);
  }
  return map;
}

export default function ScheduleMobileMonth({
  initialMonth,
  initialVisits,
  todayStr,
  onSelectVisit,
}: {
  initialMonth: string;
  initialVisits: ScheduleVisit[];
  todayStr: string;
  onSelectVisit: (visit: ScheduleVisit) => void;
}) {
  const [months, setMonths] = useState<LoadedMonth[]>([
    { key: initialMonth, visits: initialVisits, error: null },
  ]);
  const [loadingNext, setLoadingNext] = useState(false);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const monthsRef = useRef(months);
  useEffect(() => {
    monthsRef.current = months;
  }, [months]);
  // Remembers where the page was before an earlier month is added at the
  // top, so the list does not jump when it grows upward.
  const prependRestore = useRef<{ height: number; scrollY: number } | null>(null);

  const loadNext = useCallback(async () => {
    const current = monthsRef.current;
    if (busyRef.current || current.length >= MAX_EXTRA_MONTHS + 1) return;

    busyRef.current = true;
    setLoadingNext(true);

    const key = shiftMonth(current[current.length - 1].key, 1);
    const result = await loadScheduleMonth(key);

    setMonths((existing) =>
      existing.some((m) => m.key === key)
        ? existing
        : [...existing, { key, visits: result.visits, error: result.error }]
    );
    setLoadingNext(false);
    busyRef.current = false;
  }, []);

  async function loadPrevious() {
    if (busyRef.current) return;

    busyRef.current = true;
    setLoadingPrev(true);

    const key = shiftMonth(monthsRef.current[0].key, -1);
    const result = await loadScheduleMonth(key);

    prependRestore.current = {
      height: document.documentElement.scrollHeight,
      scrollY: window.scrollY,
    };
    setMonths((existing) =>
      existing.some((m) => m.key === key)
        ? existing
        : [{ key, visits: result.visits, error: result.error }, ...existing]
    );
    setLoadingPrev(false);
    busyRef.current = false;
  }

  useLayoutEffect(() => {
    const restore = prependRestore.current;
    if (!restore) return;
    prependRestore.current = null;
    window.scrollTo(0, restore.scrollY + (document.documentElement.scrollHeight - restore.height));
  }, [months]);

  // Land on today when opening the current month.
  useEffect(() => {
    if (todayStr.slice(0, 7) !== initialMonth) return;
    document.getElementById(`day-${todayStr}`)?.scrollIntoView({ block: "start" });
    // Only on first open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Next month loads as the end of the list comes into view.
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadNext();
      },
      { rootMargin: "600px 0px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [loadNext, months.length]);

  function jumpToToday() {
    document.getElementById(`day-${todayStr}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const todayLoaded = months.some((m) => m.key === todayStr.slice(0, 7));

  return (
    <div className="mt-5">
      {months.length < MAX_EXTRA_MONTHS + 1 && (
        <button
          type="button"
          onClick={loadPrevious}
          disabled={loadingPrev}
          className="mb-3 w-full rounded-xl border border-[#d8d3c6] bg-white px-4 py-2.5 text-sm font-bold text-[#174734] disabled:opacity-60"
        >
          {loadingPrev ? "Loading..." : `↑ ${monthLabel(shiftMonth(months[0].key, -1))}`}
        </button>
      )}

      {months.map((month) => {
        const byDate = groupByDate(month.visits);

        return (
          <section key={month.key} className="mb-6">
            <div className="sticky top-[64px] z-20 -mx-4 flex items-center justify-between gap-2 bg-[#f5f4ef]/95 px-4 py-2 backdrop-blur">
              <div>
                <h2 className="text-lg font-bold">{monthLabel(month.key)}</h2>
                <p className="text-xs text-[#6b705c]">
                  {month.visits.length} visit{month.visits.length === 1 ? "" : "s"}
                  {sumPrices(month.visits) > 0 ? ` · ${formatCurrency(sumPrices(month.visits))}` : ""}
                </p>
              </div>

              {todayLoaded && month.key === todayStr.slice(0, 7) && (
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="rounded-xl bg-[#d4af37] px-3 py-1.5 text-xs font-bold text-[#174734]"
                >
                  Today
                </button>
              )}
            </div>

            {month.error && (
              <p className="mb-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
                Couldn&apos;t load this month: {month.error}
              </p>
            )}

            <div className="space-y-2">
              {daysOfMonth(month.key).map((dateStr) => {
                const dayVisits = byDate.get(dateStr) ?? [];
                const total = sumPrices(dayVisits);
                const isToday = dateStr === todayStr;
                const dayNumber = Number(dateStr.slice(8));

                return (
                  <div
                    key={dateStr}
                    id={`day-${dateStr}`}
                    className={`scroll-mt-[150px] rounded-2xl bg-white shadow ${dayVisits.length > 0 ? "p-3" : "px-3 py-2"} ${
                      isToday ? "ring-2 ring-[#d4af37]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/schedule?view=day&date=${dateStr}`}
                        className="flex items-baseline gap-2"
                      >
                        <span className="text-xs font-semibold uppercase tracking-wide text-[#9c7a20]">
                          {weekdayShort(dateStr)}
                        </span>
                        <span className="text-lg font-bold">{dayNumber}</span>
                        {isToday && (
                          <span className="rounded-full bg-[#d4af37] px-2 py-0.5 text-[11px] font-bold text-[#174734]">
                            Today
                          </span>
                        )}
                      </Link>

                      <div className="flex items-center gap-2">
                        {dayVisits.length === 0 && (
                          <span className="text-xs text-[#9c9887]">No visits</span>
                        )}
                        {total > 0 && (
                          <span className="rounded-full bg-[#174734] px-2 py-0.5 text-xs font-bold text-white">
                            {formatCurrency(total)}
                          </span>
                        )}
                        <AddJobModal
                          presetStartDate={dateStr}
                          triggerLabel="+"
                          triggerClassName="rounded-full bg-[#f7f6f1] px-2.5 py-0.5 text-sm font-bold text-[#174734] transition hover:bg-[#eee9dc]"
                        />
                      </div>
                    </div>

                    {dayVisits.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {dayVisits.map((visit) => {
                          const completed = visit.statusLabel === "Completed";

                          return (
                            <button
                              key={visit.id}
                              type="button"
                              onClick={() => onSelectVisit(visit)}
                              className={`block w-full rounded-lg px-3 py-2 text-left text-sm leading-tight ${visit.serviceChipClass}`}
                            >
                              <span
                                className={`flex items-center gap-1 font-semibold ${
                                  completed ? "opacity-40" : ""
                                }`}
                              >
                                {completed && <CircleCheckIcon size={14} strokeWidth={2.5} className="shrink-0" />}
                                <span className="min-w-0 truncate">
                                  {visit.startTimeLabel} · {visit.customerName}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate text-xs font-normal opacity-80">
                                {visit.serviceLabel}
                                {visit.confirmed ? " · Confirmed" : ""}
                                {visit.tags.length > 0 ? ` · ${visit.tags.join(", ")}` : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <div ref={sentinelRef} className="py-4 text-center text-sm text-[#6b705c]">
        {loadingNext
          ? `Loading ${monthLabel(shiftMonth(months[months.length - 1].key, 1))}...`
          : months.length >= MAX_EXTRA_MONTHS + 1
            ? "Use Next at the top to keep going."
            : ""}
      </div>
    </div>
  );
}
