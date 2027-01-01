"use client";

// Who goes in the payroll file, and the download.
import { useState, type ReactNode } from "react";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import { formatCurrencyPrecise } from "@/lib/format";
import { payrollCsv, type PayrollPerson } from "@/lib/payrollLogic";

const ROW =
  "grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-t border-[#eee9dc] px-4 py-2.5 text-sm tabular-nums lg:grid-cols-[30px_minmax(0,1.5fr)_repeat(5,minmax(0,.8fr))]";
const WIDE = "hidden text-right lg:block";

export default function PayrollTable({
  label,
  fileName,
  closeHref,
  lines,
  children,
}: {
  label: string;
  fileName: string;
  closeHref: string;
  lines: PayrollPerson[];
  children: ReactNode;
}) {
  const [picked, setPicked] = useState(() => new Set(lines.filter((line) => line.include).map((line) => line.id)));
  const going = lines.filter((line) => picked.has(line.id));
  const sum = (pick: (line: PayrollPerson) => number) => going.reduce((total, line) => total + pick(line), 0);

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([payrollCsv(going)], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3.5">
        <h2 className="text-lg font-bold">Payroll, {label}</h2>
        <span className="text-[13px] text-[#6b705c]">
          {going.length} {going.length === 1 ? "person" : "people"}, {formatCurrencyPrecise(sum((line) => line.total))}
        </span>
        <div className="flex gap-2 sm:ml-auto">
          <button type="button" onClick={download} disabled={going.length === 0} className={buttonClass("primary")}>
            Download for Gusto
          </button>
          <Link href={closeHref} scroll={false} className={buttonClass("secondary")}>
            Close
          </Link>
        </div>
      </div>

      {children}

      {lines.length === 0 ? (
        <p className="border-t border-[#eee9dc] px-4 py-5 text-sm text-[#6b705c]">No hours or tips in this pay period.</p>
      ) : (
        <>
          <div className={`${ROW} hidden bg-[#f7f6f1] !py-2 !text-[11px] font-bold uppercase tracking-[0.06em] text-[#6b705c] lg:grid`}>
            <span />
            <span>Person</span>
            <span className="text-right">Hours</span>
            <span className="text-right">Overtime</span>
            <span className="text-right">Rate</span>
            <span className="text-right">Tips</span>
            <span className="text-right">Pay and Tips</span>
          </div>
          {lines.map((line) => (
            <label key={line.id} className={`${ROW} cursor-pointer hover:bg-[#fbfaf6] ${picked.has(line.id) ? "" : "text-[#174734]/45"}`}>
              <input type="checkbox" checked={picked.has(line.id)} onChange={() => toggle(line.id)} className="h-[17px] w-[17px] accent-[#174734]" />
              <span className="min-w-0">
                <b>{line.name}</b>
                {/* Phone: the columns that don't fit. */}
                <span className="block text-xs text-[#6b705c] lg:hidden">
                  {[
                    line.regular > 0 && `${line.regular} h`,
                    line.overtime > 0 && `${line.overtime} h overtime`,
                    line.tips > 0 && `${formatCurrencyPrecise(line.tips)} tips`,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <span className={WIDE}>{line.regular || "-"}</span>
              <span className={WIDE}>{line.overtime || "-"}</span>
              <span className={WIDE}>{line.rate === null ? "-" : formatCurrencyPrecise(line.rate)}</span>
              <span className={WIDE}>{line.tips > 0 ? formatCurrencyPrecise(line.tips) : "-"}</span>
              <b className="text-right">{formatCurrencyPrecise(line.total)}</b>
            </label>
          ))}
          <div className={`${ROW} bg-[#f7f6f1] font-bold`}>
            <span />
            <span>Total</span>
            <span className={WIDE}>{Math.round(sum((line) => line.regular) * 100) / 100 || "-"}</span>
            <span className={WIDE}>{Math.round(sum((line) => line.overtime) * 100) / 100 || "-"}</span>
            <span className={WIDE} />
            <span className={WIDE}>{formatCurrencyPrecise(sum((line) => line.tips))}</span>
            <span className="text-right">{formatCurrencyPrecise(sum((line) => line.total))}</span>
          </div>
        </>
      )}
      <p className="border-t border-[#eee9dc] px-4 py-2.5 text-[13px] text-[#6b705c]">Before taxes. Gusto figures the taxes and the take-home pay.</p>
    </>
  );
}
