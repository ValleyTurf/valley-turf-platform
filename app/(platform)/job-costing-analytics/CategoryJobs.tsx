"use client";

// The job list inside one service category. Drawn when the category is
// opened: a full year of jobs made the page 2.4 MB (2026-12-25).
import { useEffect, useRef, useState } from "react";
import Link from "@/app/components/Link";
import { formatCurrency, formatDateOnly as formatDateLabel } from "@/lib/format";
import { missingCosts, sortJobs, type JobSort } from "@/lib/jobSortLogic";

// One row per invoice within a category, for the click-to-expand
// drill-down — lets the user compare individual recurring customers
// against each other within a category (e.g. which Quarterly clients
// are profitable vs. not) instead of only seeing the category total.
export type CategoryJobRow = {
  jobber_invoice_id: string;
  invoice_number: string | null;
  issue_date: string | null;
  client_id: string | null;
  client_name: string;
  revenue: number;
  // direct_cost here is laborCost + materialCost + equipmentCost below,
  // NOT the invoice_cost_breakdown view's own direct_cost column. The
  // view's version comes from invoice_material_cost/invoice_equipment_cost,
  // which (like the Labor/Materials columns before the calendar-month
  // fix) still match visits to invoices via Jobber's unreliable
  // jobber_invoice_id link — confirmed live: invoices for customers with
  // no visit yet this month showed a large nonzero direct_cost pulled in
  // from an unrelated past visit, while invoices with real, currently-
  // uninvoiced material costs showed $0. Using laborCost + materialCost +
  // equipmentCost here instead means Total Cost is built from the same
  // calendar-month-matched numbers already shown in the Labor/Materials/
  // Equipment/Processing Fee columns, so the five always sum to Total
  // Cost exactly -- see fetchCostBreakdownForInvoices. Processing Fee
  // added 2026-11-05 (Ryan: "should we be factoring [tips and
  // processing fees] in?") -- tips were never part of revenue to begin
  // with, but a card-paid invoice's processing fee used to be invisible
  // here even though it was already a real expense reducing the
  // overall P&L; see CostBreakdown.processingFee's comment.
  direct_cost: number;
  overhead_allocated: number;
  estimated_profit: number;
  profit_margin_pct: number | null;
  laborCost: number;
  materialCost: number;
  equipmentCost: number;
  processingFeeCost: number;
  // True when laborCost is wholly or partly a timer-derived estimate
  // (visit_time_logs at today's rate) rather than a saved
  // visit_material_usage amount — see fetchCostBreakdownForInvoices.
  laborIsEstimated: boolean;
  // The actual visits matched to this invoice by calendar month (see
  // fetchCostBreakdownForInvoices) — shown so it's clear exactly which
  // visits a given dollar figure covers.
  visitCount: number;
  firstVisitDate: string | null;
  lastVisitDate: string | null;
};

const CELL = "px-1.5 py-1.5 2xl:px-3";

const shortDay = (day: string) => formatDateLabel(day).replace(/, \d{4}$/, "");

// Which visits the job's costs come from: "Dec 21", or "2: Dec 2 to Dec 23".
function visitsCovered(job: CategoryJobRow): string {
  if (job.visitCount === 0) return "-";
  if (!job.firstVisitDate) return String(job.visitCount);
  const first = shortDay(job.firstVisitDate);
  const last = job.lastVisitDate ? shortDay(job.lastVisitDate) : first;
  const days = first === last ? first : `${first} to ${last}`;
  return job.visitCount === 1 ? days : `${job.visitCount}: ${days}`;
}

function SortHeading({ label, by, sort, onSort, right = false }: {
  label: string;
  by: JobSort;
  sort: { by: JobSort; highFirst: boolean };
  onSort: (by: JobSort) => void;
  right?: boolean;
}) {
  const on = sort.by === by;
  return (
    <th className={`${CELL} ${right ? "text-right" : ""}`} aria-sort={on ? (sort.highFirst ? "descending" : "ascending") : undefined}>
      <button
        type="button"
        onClick={() => onSort(by)}
        className={`whitespace-nowrap font-semibold uppercase hover:text-[#174734] ${on ? "text-[#174734]" : ""}`}
      >
        {label}
        {on && <span aria-hidden="true">{sort.highFirst ? " ▼" : " ▲"}</span>}
      </button>
    </th>
  );
}

export default function CategoryJobs({ rows }: { rows: CategoryJobRow[] }) {
  const holder = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [sort, setSort] = useState<{ by: JobSort; highFirst: boolean }>({ by: "margin", highFirst: true });

  // A second tap on the same heading flips it.
  const onSort = (by: JobSort) =>
    setSort((s) => ({ by, highFirst: s.by === by ? !s.highFirst : by !== "customer" }));

  useEffect(() => {
    const card = holder.current?.closest("details");
    if (!card) return;
    const update = () => setOpen(card.open);
    update();
    card.addEventListener("toggle", update);
    return () => card.removeEventListener("toggle", update);
  }, []);

  return (
    <div ref={holder} className={open ? "mt-3" : undefined}>
      {open && (
        <div className="overflow-x-auto rounded-xl border border-[#e7e2d5]">
          {/* One line per job. Only a small screen should ever scroll. */}
          <table className="w-full whitespace-nowrap text-left text-[13px] tabular-nums">
            <thead className="bg-[#f7f6f1] text-[11px] font-semibold uppercase text-[#6b705c]">
              <tr>
                <SortHeading label="Customer" by="customer" sort={sort} onSort={onSort} />
                <SortHeading label="Margin" by="margin" sort={sort} onSort={onSort} right />
                <SortHeading label="Profit" by="profit" sort={sort} onSort={onSort} right />
                <th className={CELL}>Invoice</th>
                <SortHeading label="Date" by="date" sort={sort} onSort={onSort} />
                <th className={CELL}>Visits</th>
                <SortHeading label="Revenue" by="revenue" sort={sort} onSort={onSort} right />
                <th className={`${CELL} text-right`}>Labor</th>
                <th className={`${CELL} text-right`}>Materials</th>
                <th className={`${CELL} text-right`}>Equipment</th>
                <th className={`${CELL} text-right`}>Card fee</th>
                <th className={`${CELL} text-right`}>Overhead</th>
                <SortHeading label="Total cost" by="cost" sort={sort} onSort={onSort} right />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeae0]">
              {sortJobs(rows, sort.by, sort.highFirst).map((job) => (
                <tr key={job.jobber_invoice_id} className="hover:bg-[#fbfaf6]">
                  <td className={`${CELL} font-medium`}>
                    {job.client_id ? (
                      <Link
                        href={`/customers/${encodeURIComponent(job.client_id)}`}
                        className="text-[#174734] underline hover:text-[#9c7a20]"
                      >
                        {job.client_name}
                      </Link>
                    ) : (
                      job.client_name
                    )}
                  </td>
                  <td className={`${CELL} text-right font-semibold`}>
                    {missingCosts(job) ? (
                      <span className="text-xs text-[#9c7a20]" title="No labor or materials logged, so the margin isn't known">
                        No costs
                      </span>
                    ) : job.profit_margin_pct !== null ? (
                      `${job.profit_margin_pct.toFixed(0)}%`
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className={`${CELL} text-right font-semibold ${job.estimated_profit < 0 ? "text-red-600" : "text-green-700"}`}>
                    {formatCurrency(job.estimated_profit)}
                  </td>
                  <td className={CELL}>{job.invoice_number ?? "-"}</td>
                  <td className={`${CELL} text-[#6b705c]`}>{job.issue_date ? formatDateLabel(job.issue_date) : "-"}</td>
                  <td className={`${CELL} text-[#9c7a20]`}>{visitsCovered(job)}</td>
                  <td className={`${CELL} text-right`}>{formatCurrency(job.revenue)}</td>
                  <td className={`${CELL} text-right text-[#6b705c]`}>
                    {formatCurrency(job.laborCost)}
                    {job.laborIsEstimated && job.laborCost > 0 && (
                      <span title="Estimated from clocked time, not yet manually logged on /job-costs" className="text-[#9c7a20]">
                        *
                      </span>
                    )}
                  </td>
                  <td className={`${CELL} text-right text-[#6b705c]`}>{formatCurrency(job.materialCost)}</td>
                  <td className={`${CELL} text-right text-[#6b705c]`}>{formatCurrency(job.equipmentCost)}</td>
                  <td className={`${CELL} text-right text-[#6b705c]`}>{formatCurrency(job.processingFeeCost)}</td>
                  <td className={`${CELL} text-right text-[#6b705c]`}>{formatCurrency(job.overhead_allocated)}</td>
                  <td className={`${CELL} text-right`}>{formatCurrency(job.direct_cost + job.overhead_allocated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
