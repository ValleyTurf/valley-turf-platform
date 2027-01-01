export const dynamic = "force-dynamic";
export const revalidate = 0;

import Link from "@/app/components/Link";
import { CARD, CardRow, Fold } from "@/app/components/Cards";
import { isLowMargin, lowMarginCustomers } from "@/lib/lowMargin";
import { StatTile } from "@/app/components/ui";
import { selectByIds } from "@/lib/selectByIds";
import CategoryJobs, { type CategoryJobRow } from "./CategoryJobs";
import {
  toNumber,
  formatCurrency,
  formatNumber,
  formatDateOnly as formatDateLabel,
} from "@/lib/format";
import {
  buildCategorySummaries,
  fetchAllInvoiceCosts,
  fetchCostBreakdownForInvoices,
  filterRowsByRange,
  summarizeCategories,
  type CostBreakdown,
  type InvoiceCostRow,
} from "@/lib/jobCostingSummary";

type JobCostingAnalyticsProps = {
  searchParams: Promise<{
    timeframe?: string;
    start?: string;
    end?: string;
  }>;
};

type Timeframe =
  | "last-7-days"
  | "last-month"
  | "this-month"
  | "last-90-days"
  | "ytd"
  | "all-time"
  | "custom";

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getPhoenixToday(): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = Number(parts.find((part) => part.type === "year")?.value ?? 0);
  const month = Number(
    parts.find((part) => part.type === "month")?.value ?? 1
  );
  const day = Number(parts.find((part) => part.type === "day")?.value ?? 1);

  return new Date(Date.UTC(year, month - 1, day));
}

function isTimeframe(value: string | undefined): value is Timeframe {
  return [
    "last-7-days",
    "last-month",
    "this-month",
    "last-90-days",
    "ytd",
    "all-time",
    "custom",
  ].includes(value ?? "");
}

function getDateRange(
  timeframe: Timeframe,
  customStart?: string,
  customEnd?: string
): { startDate: string | null; endDate: string; label: string } {
  const today = getPhoenixToday();
  let start: Date | null = new Date(today);
  let end = new Date(today);

  if (timeframe === "last-7-days") {
    start!.setUTCDate(start!.getUTCDate() - 6);
  } else if (timeframe === "last-month") {
    start = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)
    );
    end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  } else if (timeframe === "this-month") {
    start = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)
    );
  } else if (timeframe === "last-90-days") {
    start!.setUTCDate(start!.getUTCDate() - 89);
  } else if (timeframe === "ytd") {
    start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  } else if (timeframe === "all-time") {
    start = null;
  } else if (timeframe === "custom") {
    const parsedStart = customStart
      ? new Date(`${customStart}T00:00:00Z`)
      : null;
    const parsedEnd = customEnd ? new Date(`${customEnd}T00:00:00Z`) : null;

    if (parsedStart && !Number.isNaN(parsedStart.getTime())) {
      start = parsedStart;
    }

    if (parsedEnd && !Number.isNaN(parsedEnd.getTime())) {
      end = parsedEnd;
    }

    if (start && start > end) {
      [start, end] = [end, start];
    }
  }

  const startDate = start ? formatDateInput(start) : null;
  const endDate = formatDateInput(end);

  const label = startDate
    ? `${formatDateLabel(startDate)} – ${formatDateLabel(endDate)}`
    : `All time through ${formatDateLabel(endDate)}`;

  return { startDate, endDate, label };
}

// Groups the (already timeframe-filtered) invoice rows by category into
// per-job detail rows for the drill-down, joining in customer name and
// invoice number/link the same batched-IN-query way lib/visitReport.ts
// and lib/transactions.ts join their own tables. The list
// itself puts them in order (lib/jobSortLogic.ts).
function buildCategoryJobRows(
  rows: InvoiceCostRow[],
  customerNames: Map<string, string>,
  invoiceMeta: Map<string, InvoiceMeta>,
  costBreakdowns: Map<string, CostBreakdown>
): Map<string, CategoryJobRow[]> {
  const map = new Map<string, CategoryJobRow[]>();

  for (const row of rows) {
    const category = row.service_category || "Uncategorized";
    const revenue = toNumber(row.revenue);
    const overhead = toNumber(row.overhead_allocated);
    const meta = invoiceMeta.get(row.jobber_invoice_id);
    const breakdown = costBreakdowns.get(row.jobber_invoice_id);
    // See the CategoryJobRow type comment above: direct_cost is
    // laborCost + materialCost + equipmentCost + processingFeeCost, not
    // the view's own (unreliable) column.
    const directCost =
      (breakdown?.labor ?? 0) +
      (breakdown?.materials ?? 0) +
      (breakdown?.equipment ?? 0) +
      (breakdown?.processingFee ?? 0);
    const profit = revenue - directCost - overhead;

    const jobRow: CategoryJobRow = {
      jobber_invoice_id: row.jobber_invoice_id,
      invoice_number: meta?.invoice_number ?? null,
      issue_date: row.issue_date,
      client_id: row.jobber_client_id,
      client_name: row.jobber_client_id
        ? customerNames.get(row.jobber_client_id) ?? "Unknown Customer"
        : "Unknown Customer",
      revenue,
      direct_cost: directCost,
      overhead_allocated: overhead,
      estimated_profit: profit,
      profit_margin_pct: revenue > 0 ? (profit / revenue) * 100 : null,
      laborCost: breakdown?.labor ?? 0,
      materialCost: breakdown?.materials ?? 0,
      equipmentCost: breakdown?.equipment ?? 0,
      processingFeeCost: breakdown?.processingFee ?? 0,
      laborIsEstimated: breakdown?.unloggedLabor ?? false,
      visitCount: breakdown?.visitCount ?? 0,
      firstVisitDate: breakdown?.firstVisitDate ?? null,
      lastVisitDate: breakdown?.lastVisitDate ?? null,
    };

    const list = map.get(category) ?? [];
    list.push(jobRow);
    map.set(category, list);
  }

  return map;
}

async function fetchCustomerNamesByIds(ids: string[]): Promise<Map<string, string>> {
  const { rows, error } = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    ids
  );
  if (error) throw new Error(error);
  return new Map(rows.map((row) => [row.jobber_client_id, row.full_name || "Unknown Customer"]));
}

type InvoiceMeta = { invoice_number: string | null };

async function fetchInvoiceMetaByIds(ids: string[]): Promise<Map<string, InvoiceMeta>> {
  const { rows, error } = await selectByIds<InvoiceMeta & { jobber_invoice_id: string }>(
    "jobber_invoices",
    "jobber_invoice_id, invoice_number",
    "jobber_invoice_id",
    ids
  );
  if (error) throw new Error(error);
  return new Map(rows.map((row) => [row.jobber_invoice_id, row]));
}

export default async function JobCostingAnalyticsPage({
  searchParams,
}: JobCostingAnalyticsProps) {
  const params = await searchParams;
  const timeframe: Timeframe = isTimeframe(params.timeframe)
    ? params.timeframe
    : "this-month";

  const { startDate, endDate, label } = getDateRange(
    timeframe,
    params.start,
    params.end
  );

  const timeframeOptions: Array<{ value: Timeframe; label: string }> = [
    { value: "last-7-days", label: "Last 7 Days" },
    { value: "last-month", label: "Last Month" },
    { value: "this-month", label: "This Month" },
    { value: "last-90-days", label: "Last 90 Days" },
    { value: "ytd", label: "YTD" },
    { value: "all-time", label: "All Time" },
    { value: "custom", label: "Custom" },
  ];

  let allRows: InvoiceCostRow[] = [];
  let fetchError: string | null = null;

  try {
    allRows = await fetchAllInvoiceCosts();
  } catch (err) {
    fetchError = err instanceof Error ? err.message : "Unknown error";
  }

  const rows = filterRowsByRange(allRows, startDate, endDate);

  // Scoped to `rows` (the selected timeframe). Shared between the category
  // cards and the per-job drill-down below so both agree with each other.
  let costBreakdowns: Map<string, CostBreakdown> = new Map();
  try {
    costBreakdowns = await fetchCostBreakdownForInvoices(rows);
  } catch (err) {
    // Say so rather than showing every job at $0 cost.
    fetchError = `Costs couldn't be loaded: ${err instanceof Error ? err.message : "unknown error"}`;
  }

  const categories = buildCategorySummaries(rows, costBreakdowns);

  // Per-job drill-down data for the currently selected timeframe only —
  // scoped to `rows`, not `allRows`, so expanding a category shows the
  // same jobs the category card's own totals are built from. Non-fatal
  // on failure: the category summaries above are the core feature and
  // still render fine without the expanded job list.
  let categoryJobRows: Map<string, CategoryJobRow[]> = new Map();
  try {
    const clientIds = Array.from(
      new Set(
        rows
          .map((row) => row.jobber_client_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const invoiceIds = Array.from(
      new Set(rows.map((row) => row.jobber_invoice_id))
    );

    const [customerNames, invoiceMeta] = await Promise.all([
      fetchCustomerNamesByIds(clientIds),
      fetchInvoiceMetaByIds(invoiceIds),
    ]);

    categoryJobRows = buildCategoryJobRows(
      rows,
      customerNames,
      invoiceMeta,
      costBreakdowns
    );
  } catch (err) {
    console.error("Category drill-down lookup failed:", err);
  }

  const lowCustomers = lowMarginCustomers([...categoryJobRows.values()].flat());
  const { totals, overallMargin } = summarizeCategories(categories);

  const maxProfit = Math.max(
    1,
    ...categories.map((c) => Math.abs(c.total_estimated_profit))
  );

  function buildUrl(overrides: Partial<{ timeframe: Timeframe }>): string {
    const p = new URLSearchParams();
    const nextTimeframe = overrides.timeframe ?? timeframe;
    p.set("timeframe", nextTimeframe);

    if (nextTimeframe === "custom") {
      if (params.start) p.set("start", params.start);
      if (params.end) p.set("end", params.end);
    }

    return `/job-costing-analytics?${p.toString()}`;
  }

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
              Reports
            </p>

            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Job Costing Analytics
            </h1>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/job-costs"
              className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
            >
              Log Job Costs
            </Link>

            <Link
              href="/revenue"
              className="rounded-xl bg-[#174734] px-5 py-3 text-center text-sm font-bold text-white transition hover:bg-[#226246]"
            >
              Back to Financial Dashboard
            </Link>
          </div>
        </header>

        <section
          id="timeframe"
          className="mt-5 scroll-mt-6 rounded-2xl bg-white p-4 shadow"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">
                Timeframe
              </p>
              <h2 className="mt-0.5 text-xl font-bold">{label}</h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {timeframeOptions.map((option) => (
                <Link
                  key={option.value}
                  href={buildUrl({ timeframe: option.value })}
                  scroll={false}
                  className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
                    timeframe === option.value
                      ? "bg-[#d4af37] text-[#174734]"
                      : "border border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
                  }`}
                >
                  {option.label}
                </Link>
              ))}
            </div>
          </div>

          {timeframe === "custom" && (
            <form
              method="GET"
              action="/job-costing-analytics#timeframe"
              className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl bg-[#f7f6f1] p-4"
            >
              <input type="hidden" name="timeframe" value="custom" />

              <label className="text-sm font-semibold text-[#6b705c]">
                Start date
                <input
                  type="date"
                  name="start"
                  defaultValue={startDate ?? ""}
                  className="mt-1 block rounded-xl border border-[#d8d3c6] bg-white px-3 py-2 text-[#174734]"
                />
              </label>

              <label className="text-sm font-semibold text-[#6b705c]">
                End date
                <input
                  type="date"
                  name="end"
                  defaultValue={endDate}
                  className="mt-1 block rounded-xl border border-[#d8d3c6] bg-white px-3 py-2 text-[#174734]"
                />
              </label>

              <button
                type="submit"
                className="rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white"
              >
                Apply Dates
              </button>
            </form>
          )}
        </section>

        {fetchError ? (
          <section className="mt-4 rounded-2xl border border-red-200 bg-white p-5 shadow">
            <p className="font-bold text-red-700">
              Analytics could not be loaded
            </p>
            <p className="mt-1 text-sm text-red-600">{fetchError}</p>
          </section>
        ) : categories.length === 0 ? (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-sm text-[#6b705c]">
              No invoice data found for this timeframe.
            </p>
          </section>
        ) : (
          <>
            <section className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile center label="Total revenue" value={formatCurrency(totals.revenue)} />
              <StatTile
                center
                label="Total cost"
                value={formatCurrency(totals.directCost + totals.overhead)}
                hint={`${formatCurrency(totals.directCost)} direct, ${formatCurrency(totals.overhead)} overhead, no marketing`}
              />
              <StatTile
                center
                label="Estimated profit"
                value={formatCurrency(totals.profit)}
                tone={totals.profit >= 0 ? "good" : "bad"}
              />
              <StatTile center label="Overall margin" value={`${overallMargin.toFixed(1)}%`} />
            </section>

            <section className="mt-4 rounded-2xl bg-white p-4 shadow">
              <h2 className="text-xl font-bold">
                Profit by Service Category
              </h2>

              <div className="mt-3 space-y-3">
                {categories.map((category) => {
                  const isNegative = category.total_estimated_profit < 0;
                  const barWidth = Math.max(
                    2,
                    (Math.abs(category.total_estimated_profit) / maxProfit) *
                      100
                  );
                  const unloggedPct =
                    category.invoice_count > 0
                      ? (category.unlogged_count / category.invoice_count) *
                        100
                      : 0;
                  const jobRows =
                    categoryJobRows.get(category.service_category) ?? [];

                  return (
                    <details
                      key={category.service_category}
                      className="group rounded-2xl border border-[#e7e2d5] px-4 py-3"
                    >
                      <summary className="flex cursor-pointer list-none flex-col gap-1 [&::-webkit-details-marker]:hidden sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 sm:flex sm:items-baseline sm:gap-3">
                          <p className="flex items-center gap-1.5 font-bold">
                            <svg
                              viewBox="0 0 20 20"
                              fill="currentColor"
                              className="h-3.5 w-3.5 flex-shrink-0 text-[#9c7a20] transition-transform group-open:rotate-90"
                            >
                              <path
                                fillRule="evenodd"
                                d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                                clipRule="evenodd"
                              />
                            </svg>
                            {category.service_category}
                          </p>
                          <p className="text-sm text-[#6b705c]">
                            {formatNumber(category.invoice_count)} invoices
                            {unloggedPct > 0 && (
                              <span className="text-[#9c7a20]">
                                {" "}
                                · {unloggedPct.toFixed(0)}% unlogged
                              </span>
                            )}
                            {jobRows.length > 0 && (
                              <span> · click to see jobs</span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-baseline gap-3">
                          <p
                            className={`text-xl font-bold ${
                              isNegative ? "text-red-600" : "text-green-700"
                            }`}
                          >
                            {formatCurrency(category.total_estimated_profit)}
                          </p>
                          <p className={`text-sm ${isLowMargin(category.profit_margin_pct) ? "font-bold text-red-700" : "text-[#6b705c]"}`}>
                            {category.profit_margin_pct !== null
                              ? `${category.profit_margin_pct.toFixed(1)}% margin`
                              : "— margin"}
                            {isLowMargin(category.profit_margin_pct) && ", low"}
                          </p>
                        </div>
                      </summary>

                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eeeae0]">
                        <div
                          className={`h-full rounded-full ${
                            isNegative ? "bg-red-500" : "bg-[#174734]"
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm [&>div]:flex [&>div]:gap-1.5">
                        <div>
                          <p className="text-[#6b705c]">Revenue</p>
                          <p className="font-semibold">
                            {formatCurrency(category.total_revenue)}
                          </p>
                        </div>

                        <div>
                          <p className="text-[#6b705c]">Direct Cost</p>
                          <p className="font-semibold">
                            {formatCurrency(category.total_direct_cost)}
                          </p>
                        </div>

                        <div>
                          <p className="text-[#6b705c]">Overhead</p>
                          <p className="font-semibold">
                            {formatCurrency(
                              category.total_overhead_allocated
                            )}
                          </p>
                        </div>

                        <div>
                          <p className="text-[#6b705c]">Avg / Job</p>
                          <p className="font-semibold">
                            {formatCurrency(category.avg_profit_per_job)}
                          </p>
                        </div>
                      </div>

                      {jobRows.length > 0 && <CategoryJobs rows={jobRows} />}
                    </details>
                  );
                })}
              </div>
            </section>

            {lowCustomers.length > 0 && (
              <div className="mt-4">
                <Fold title="Customers Under 30%" status={lowCustomers.length}>
                  <div className="mt-4 grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
                    {lowCustomers.map((customer) => (
                      <Link key={customer.id} href={`/customers/${encodeURIComponent(customer.id)}`} className={`block ${CARD}`}>
                        <CardRow
                          title={customer.name}
                          sub={`${formatCurrency(customer.profit)} profit on ${formatCurrency(customer.revenue)}`}
                          value={<span className="text-red-700">{customer.margin.toFixed(0)}%</span>}
                        />
                      </Link>
                    ))}
                  </div>
                </Fold>
              </div>
            )}

            <p className="mt-4 text-xs text-[#9c7a20]">
              Labor, Materials, Equipment, Processing Fee, and Overhead
              always sum to Total Cost exactly —
              <span className="whitespace-nowrap"> *</span>{" "}
              marks Labor that&apos;s estimated from clocked time because it
              hasn&apos;t been manually saved on{" "}
              <Link href="/job-costs" className="underline">
                /job-costs
              </Link>{" "}
              yet, priced at today&apos;s rate rather than a point-in-time
              one. Visits (in a category&apos;s job list above) is which visits
              that dollar figure covers —
              matched to the invoice by calendar month (same month as the
              invoice date).
            </p>
          </>
        )}
      </div>
    </main>
  );
}
