"use client";

import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { formatHoursMinutes } from "@/lib/shiftHours";
import { deleteShift, updateShift } from "../timecards/actions";
import ShiftForm from "./ShiftForm";

export type ClockIn = {
  id: string;
  person: string;
  day: string;
  dayLabel: string;
  from: string; // HH:MM, Phoenix
  to: string | null; // null while still clocked in
  minutes: number;
  notes: string | null;
  corrected: boolean;
};

// "14:05" as "2:05 PM"
function spoken(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

// One line per day, each time on it a button that opens it to fix or delete.
export default function ClockIns({ rows }: { rows: ClockIn[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, go] = useTransition();
  const days = Array.from(new Set(rows.map((row) => row.day)));

  return (
    <div>
      {days.map((day) => {
        const onDay = rows.filter((row) => row.day === day).reverse();
        const open = onDay.find((row) => row.id === openId);

        return (
          <div key={day} className="border-b border-[#e9e4d6] py-1.5 last:border-0">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b className="w-14 shrink-0 text-[13px]">{onDay[0].dayLabel}</b>
              {onDay.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  aria-expanded={row.id === openId}
                  title={row.notes ?? undefined}
                  onClick={() => {
                    setError(null);
                    setOpenId(row.id === openId ? null : row.id);
                  }}
                  className={`rounded-lg border bg-white px-2 py-1 text-[13px] hover:border-[#174734] ${row.id === openId ? "border-[#174734]" : "border-[#d8d3c6]"}`}
                >
                  {spoken(row.from)} to {row.to ? spoken(row.to) : "now"}
                  {row.corrected && <span className="ml-1.5 text-[11px] font-bold text-[#9c7a20]">corrected</span>}
                </button>
              ))}
              <b className="ml-auto tabular-nums">{formatHoursMinutes(onDay.reduce((total, row) => total + row.minutes, 0))}</b>
            </div>
            {onDay.map(
              (row) =>
                row.notes && (
                  <p key={row.id} className="mt-1 text-xs text-[#6b705c] sm:ml-16">
                    {row.notes}
                  </p>
                ),
            )}
            {open && (
              <div className="mt-2 rounded-xl border border-[#d4af37] bg-white p-3">
                <ShiftForm
                  key={open.id}
                  start={{ date: open.day, clockInTime: open.from, clockOutTime: open.to, notes: open.notes }}
                  onSave={(times) => updateShift({ shiftId: open.id, ...times })}
                  onDone={() => setOpenId(null)}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(`Delete this clock-in for ${open.person}?`)) return;
                      go(async () => setError((await deleteShift(open.id)).error));
                    }}
                    className={`${buttonClass("secondary", "sm")} text-red-700`}
                  >
                    {busy ? "Deleting..." : "Delete"}
                  </button>
                </ShiftForm>
                {error && <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
