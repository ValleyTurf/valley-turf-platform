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

function SortHeading({ label, by, sort, onSort, right = false }: {
  label: string;
  by: JobSort;
  sort: { by: JobSort; highFirst: boolean };
  onSort: (by: JobSort) => void;
  right?: boolean;
}) {
  const on = sort.by === by;
  return (
    <th className={`px-4 py-2 ${right ? "text-right" : ""}`} aria-sort={on ? (sort.highFirst ? "descending" : "ascending") : undefined}>
      <button
        type="button"
        onClick={() => onSort(by)}
        className={`whitespace-nowrap font-semibold uppercase tracking-wide hover:text-[#174734] ${on ? "text-[#174734]" : ""}`}
      >
        {label}
        <span aria-hidden="true" className={on ? "" : "invisible"}>{sort.highFirst ? " ▼" : " ▲"}</span>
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
    <div ref={holder} className={open ? "mt-5" : undefined}>
      {open && (
      <div className="overflow-x-auto rounded-xl border border-[#e7e2d5]">
        <table className="w-full min-w-[1060px] text-left text-sm">
          <thead className="bg-[#f7f6f1] text-xs font-semibold uppercase tracking-wide text-[#6b705c]">
            <tr>
              <SortHeading label="Customer" by="customer" sort={sort} onSort={onSort} />
              <SortHeading label="Margin" by="margin" sort={sort} onSort={onSort} right />
              <SortHeading label="Profit" by="profit" sort={sort} onSort={onSort} right />
              <th className="px-4 py-2">Invoice</th>
              <SortHeading label="Date" by="date" sort={sort} onSort={onSort} />
              <SortHeading label="Revenue" by="revenue" sort={sort} onSort={onSort} right />
              <th className="px-4 py-2 text-right">
                Labor
              </th>
              <th className="px-4 py-2 text-right">
                Materials
              </th>
              <th className="px-4 py-2 text-right">
                Equipment
              </th>
              <th className="px-4 py-2 text-right">
                Processing Fee
              </th>
              <th className="px-4 py-2 text-right">
                Overhead
              </th>
              <SortHeading label="Total Cost" by="cost" sort={sort} onSort={onSort} right />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eeeae0]">
            {sortJobs(rows, sort.by, sort.highFirst).map((job) => (
              <tr key={job.jobber_invoice_id}>
                <td className="px-4 py-2 font-medium">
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
                <td className="px-4 py-2 text-right font-semibold">
                  {job.profit_margin_pct !== null
                    ? `${job.profit_margin_pct.toFixed(0)}%`
                    : "—"}
                  {missingCosts(job) && (
                    <p className="whitespace-nowrap text-xs text-[#9c7a20]">Costs not logged</p>
                  )}
                </td>
                <td
                  className={`px-4 py-2 text-right font-semibold ${
                    job.estimated_profit < 0
                      ? "text-red-600"
                      : "text-green-700"
                  }`}
                >
                  {formatCurrency(job.estimated_profit)}
                </td>
                <td className="px-4 py-2">
                  {job.invoice_number ?? "—"}
                  </td>
                <td className="whitespace-nowrap px-4 py-2 text-[#6b705c]">
                  <p>
                    {job.issue_date
                      ? formatDateLabel(job.issue_date)
                      : "—"}
                  </p>
                  {job.visitCount > 0 && (
                    <p className="mt-0.5 text-xs text-[#9c7a20]">
                      {job.visitCount} visit
                      {job.visitCount === 1 ? "" : "s"}
                      {job.firstVisitDate && (
                        <>
                          {" · "}
                          {formatDateLabel(job.firstVisitDate)}
                          {job.lastVisitDate &&
                            job.lastVisitDate !==
                              job.firstVisitDate && (
                              <>
                                {" – "}
                                {formatDateLabel(job.lastVisitDate)}
                              </>
                            )}
                        </>
                      )}
                    </p>
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  {formatCurrency(job.revenue)}
                </td>
                <td className="px-4 py-2 text-right text-[#6b705c]">
                  {formatCurrency(job.laborCost)}
                  {job.laborIsEstimated &&
                    job.laborCost > 0 && (
                      <span
                        title="Estimated from clocked time, not yet manually logged on /job-costs"
                        className="ml-1 text-[#9c7a20]"
                      >
                        *
                      </span>
                    )}
                </td>
                <td className="px-4 py-2 text-right text-[#6b705c]">
                  {formatCurrency(job.materialCost)}
                </td>
                <td className="px-4 py-2 text-right text-[#6b705c]">
                  {formatCurrency(job.equipmentCost)}
                </td>
                <td className="px-4 py-2 text-right text-[#6b705c]">
                  {formatCurrency(job.processingFeeCost)}
                </td>
                <td className="px-4 py-2 text-right text-[#6b705c]">
                  {formatCurrency(job.overhead_allocated)}
                </td>
                <td className="px-4 py-2 text-right">
                  {formatCurrency(
                    job.direct_cost +
                      job.overhead_allocated
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
