"use client";

import { useState, useTransition, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";

const FIELD =
  "rounded-lg border border-[#d9d4c6] bg-white px-2 py-1.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export type ShiftTimes = { date: string; clockInTime: string; clockOutTime: string | null; notes: string | null };

// Date, in, out and notes: used to add hours and to fix a clock-in.
export default function ShiftForm({
  start,
  onSave,
  onDone,
  children,
}: {
  start: ShiftTimes;
  onSave: (times: ShiftTimes) => Promise<{ error: string | null }>;
  onDone: () => void;
  children?: ReactNode;
}) {
  const [busy, go] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      // Not a form action: those empty the boxes afterwards, even on an error.
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "").trim();
        setError(null);
        go(async () => {
          const result = await onSave({
            date: text("date"),
            clockInTime: text("in"),
            clockOutTime: text("out") || null,
            notes: text("notes") || null,
          });
          if (result.error) setError(result.error);
          else onDone();
        });
      }}
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <input type="date" name="date" required defaultValue={start.date} aria-label="Date" className={FIELD} />
      <input type="time" name="in" required defaultValue={start.clockInTime} aria-label="Clock in" className={FIELD} />
      to
      <input type="time" name="out" defaultValue={start.clockOutTime ?? ""} aria-label="Clock out" className={FIELD} />
      <input
        type="text"
        name="notes"
        defaultValue={start.notes ?? ""}
        placeholder="Notes"
        aria-label="Notes"
        className={`${FIELD} min-w-[120px] flex-1`}
      />
      <button type="submit" disabled={busy} className={buttonClass("primary", "sm")}>
        {busy ? "Saving..." : "Save"}
      </button>
      {children}
      <button type="button" onClick={onDone} className={buttonClass("ghost", "sm")}>
        Cancel
      </button>
      {error && <p className="w-full text-xs font-semibold text-red-700">{error}</p>}
    </form>
  );
}
