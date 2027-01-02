"use client";

import Link from "@/app/components/Link";
import { useState } from "react";
import { formatCurrency } from "@/lib/format";
import { useAccess } from "@/app/components/AccessProvider";
import AddJobModal from "@/app/components/AddJobModal";
import type { GridDate, ScheduleVisit } from "./types";
import { CircleCheckIcon } from "@/app/components/icons";

// "10:15 AM" -> "10:15am", "9:00 AM" -> "9am" for tight month cells.
function shortTime(label: string | null | undefined): string {
  if (!label) return "";
  return label.replace(/:00(?=\s*[AP]M)/i, "").replace(/\s*([AP])M$/i, (_m, ap: string) => `${ap.toLowerCase()}m`);
}

// Native HTML5 drag-and-drop data-transfer key for a dragged visit's id —
// month view only, per how this was scoped (week view stays click-only).
const VISIT_DRAG_TYPE = "application/x-vtr-visit-id";

// Small rounded-full $ badge dropped at the bottom of a day cell —
// shared between week and month layouts below rather than duplicated,
// and only rendered when there's a nonzero total so days with no priced
// visits (unscheduled/no linked job) don't show a "$0" badge.
function DailyTotalPill({ total }: { total: number }) {
  if (total <= 0) return null;

  return (
    <p className="mt-1.5 inline-block rounded-full bg-[#174734] px-2 py-0.5 text-xs font-bold text-white">
      {formatCurrency(total)}
    </p>
  );
}

export default function ScheduleGrids({
  view,
  dates,
  visitsByDate,
  dailyTotals,
  selectedId,
  onSelectVisit,
  onHoverVisit,
  onDropVisit,
}: {
  view: "week" | "month";
  dates: GridDate[];
  visitsByDate: Record<string, ScheduleVisit[]>;
  dailyTotals: Record<string, number>;
  selectedId: string | null;
  onSelectVisit: (visit: ScheduleVisit) => void;
  // Called with a visit's id on hover-in, and null on hover-out —
  // highlights that visit's pin on the map without clicking into it
  // (and without touching selectedId, which drives the detail modal).
  onHoverVisit: (id: string | null) => void;
  onDropVisit: (visitId: string, newDateStr: string) => void;
}) {
  const { can } = useAccess();
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  if (view === "week") {
    return (
      <section className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-7">
        {dates.map((day) => {
          const dayVisits = visitsByDate[day.dateStr] ?? [];
          const visibleVisits = dayVisits.slice(0, 5);
          const remaining = dayVisits.length - visibleVisits.length;

          return (
            <div
              key={day.dateStr}
              className={`rounded-2xl bg-white p-3 shadow ${
                day.isToday ? "ring-2 ring-[#d4af37]" : ""
              }`}
            >
              <Link href={day.dayHref} className="block hover:underline">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#9c7a20]">
                  {day.weekdayShort}
                </p>
                <p className="text-lg font-bold">{day.dayNumber}</p>
              </Link>

              <div className="mt-2 space-y-1.5">
                {dayVisits.length === 0 ? (
                  <p className="text-xs text-[#6b705c]">No visits</p>
                ) : (
                  <>
                    {visibleVisits.map((visit) => {
                      const completed = visit.statusLabel === "Completed";

                      return (
                        <button
                          key={visit.id}
                          type="button"
                          onClick={() => onSelectVisit(visit)}
                          onMouseEnter={() => onHoverVisit(visit.id)}
                          onMouseLeave={() => onHoverVisit(null)}
                          className={`flex w-full items-start gap-1.5 rounded text-left text-sm ${
                            visit.id === selectedId
                              ? "ring-2 ring-[#d4af37]"
                              : ""
                          }`}
                        >
                          <span
                            className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${visit.statusDotClass}`}
                          />
                          <span className="min-w-0 flex-1">
                            <span
                              className={`flex items-center gap-1 truncate hover:underline ${
                                completed
                                  ? "text-[#6b705c] opacity-45"
                                  : ""
                              }`}
                            >
                              {completed && (
                                <CircleCheckIcon size={13} strokeWidth={2.5} className="shrink-0 text-green-600" />
                              )}
                              {visit.startTimeLabel} · {visit.customerName}
                            </span>
                            <span className="block truncate text-xs text-[#9c7a20]">
                              {visit.serviceLabel}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    {remaining > 0 && (
                      <p className="text-xs font-semibold text-[#9c7a20]">
                        +{remaining} more
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <DailyTotalPill total={dailyTotals[day.dateStr] ?? 0} />
                <AddJobModal
                  presetStartDate={day.dateStr}
                  triggerLabel="+"
                  triggerClassName="rounded-full bg-[#f7f6f1] px-2 py-0.5 text-xs font-bold text-[#174734] transition hover:bg-[#eee9dc]"
                />
              </div>
            </div>
          );
        })}
      </section>
    );
  }

  const weekdayHeaders = dates.slice(0, 7);

  return (
    <section className="mt-4 hidden overflow-hidden rounded-2xl bg-white shadow md:block">
      <div className="overflow-x-auto">
        <div className="min-w-[840px]">
          <div className="grid grid-cols-7 border-b border-[#eee9dc] bg-[#f7f6f1]">
            {weekdayHeaders.map((day) => (
              <div
                key={day.weekdayShort}
                className="p-2 text-center text-xs font-bold uppercase tracking-wide text-[#9c7a20]"
              >
                {day.weekdayShort}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {dates.map((day) => {
              const dayVisits = day.inMonth
                ? visitsByDate[day.dateStr] ?? []
                : [];

              const isDragOver = day.inMonth && dragOverDate === day.dateStr;

              return (
                <div
                  key={day.dateStr}
                  onDragOver={(event) => {
                    if (!day.inMonth) return;
                    event.preventDefault();
                    if (dragOverDate !== day.dateStr) {
                      setDragOverDate(day.dateStr);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === day.dateStr) setDragOverDate(null);
                  }}
                  onDrop={(event) => {
                    if (!day.inMonth) return;
                    event.preventDefault();
                    setDragOverDate(null);
                    const visitId = event.dataTransfer.getData(VISIT_DRAG_TYPE);
                    if (visitId) onDropVisit(visitId, day.dateStr);
                  }}
                  className={`min-h-[104px] border-b border-r border-[#eee9dc] p-1.5 transition ${
                    day.inMonth ? "bg-white" : "bg-[#faf9f5]"
                  } ${isDragOver ? "bg-[#fdf8ea] ring-2 ring-inset ring-[#d4af37]" : ""}`}
                >
                  <Link
                    href={day.dayHref}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition hover:bg-[#f0eee6] ${
                      day.isToday
                        ? "bg-[#d4af37] text-[#174734]"
                        : day.inMonth
                          ? "text-[#174734]"
                          : "text-[#b5b09f]"
                    }`}
                  >
                    {day.dayNumber}
                  </Link>

                  <div className="mt-1 space-y-1">
                    {dayVisits.map((visit) => {
                      const completed = visit.statusLabel === "Completed";

                      return (
                        <button
                          key={visit.id}
                          type="button"
                          draggable={can("schedule_move")}
                          onDragStart={(event) => {
                            event.dataTransfer.setData(
                              VISIT_DRAG_TYPE,
                              visit.id
                            );
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onClick={() => onSelectVisit(visit)}
                          onMouseEnter={() => onHoverVisit(visit.id)}
                          onMouseLeave={() => onHoverVisit(null)}
                          title={`${visit.serviceLabel} — ${visit.customerName} (drag to move)`}
                          className={`block w-full cursor-grab truncate rounded px-1.5 py-0.5 text-left text-xs leading-tight transition hover:brightness-95 active:cursor-grabbing ${
                            visit.serviceChipClass
                          } ${
                            visit.id === selectedId
                              ? "ring-2 ring-[#174734]"
                              : ""
                          }`}
                        >
                          {/* Look-and-feel pass (2026-12-21): done visits fade with a
                              check instead of a strike-through; short times. */}
                          <span
                            className={`flex items-center gap-1 truncate font-semibold ${
                              completed ? "opacity-40" : ""
                            }`}
                          >
                            {completed && <CircleCheckIcon size={12} strokeWidth={2.5} className="shrink-0" />}
                            <span className="shrink-0 tabular-nums">{shortTime(visit.startTimeLabel)}</span>
                            <span className="truncate">{visit.customerName}</span>
                          </span>
                          <span className={`block truncate font-normal ${completed ? "opacity-35" : "opacity-80"}`}>
                            {visit.serviceLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {day.inMonth && (
                    <div className="mt-1 flex items-center gap-1">
                      <DailyTotalPill total={dailyTotals[day.dateStr] ?? 0} />
                      <AddJobModal
                        presetStartDate={day.dateStr}
                        triggerLabel="+"
                        triggerClassName="rounded-full bg-[#f7f6f1] px-1.5 py-0 text-xs font-bold leading-4 text-[#174734] transition hover:bg-[#eee9dc]"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
