"use client";

// One vendor, category or entry type on Totals and Journal. Its rows are
// drawn only once it's opened, so a full year of expenses stays light.
import { useState } from "react";
import ExpenseRowItem, { type ExpenseRow } from "./ExpenseRowItem";
import { formatCurrencyPrecise as formatCurrency } from "@/lib/format";

export default function ExpenseGroup({
  label,
  asBadge = false,
  total,
  rows,
}: {
  label: string;
  asBadge?: boolean;
  total: number;
  rows: ExpenseRow[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className={`rounded-xl border border-[#e7e2d5] px-3 py-2 ${open ? "col-span-full" : ""}`}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-bold">
          {asBadge ? (
            <span className="shrink-0 rounded-full bg-[#1d4ed8]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1d4ed8]">
              {label}
            </span>
          ) : (
            label
          )}
          <span className="font-normal text-[#6b705c]">({rows.length})</span>
        </p>
        <p className="shrink-0 text-sm font-bold">{formatCurrency(total)}</p>
      </summary>
      {open && (
        <div className="mt-3 grid items-start gap-2 lg:grid-cols-2 min-[106rem]:grid-cols-3 border-t border-[#e7e2d5] pt-3">
          {rows.map((expense) => (
            <ExpenseRowItem key={expense.id} expense={expense} />
          ))}
        </div>
      )}
    </details>
  );
}
