export const dynamic = "force-dynamic";
export const revalidate = 0;
// YTD (and any other multi-hundred-row range) needs more headroom than
// Vercel's default function timeout — same reasoning as the sync routes'
// maxDuration bumps, just for a page render instead of a sync job.
export const maxDuration = 60;

import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import MoneyTabs from "../invoices/MoneyTabs";
import { formatCurrencyPrecise, formatDateOnly, formatNumber } from "@/lib/format";
import {
  getTransactionDateRange,
  isTransactionTimeframe,
  type TransactionSortField,
  type TransactionTimeframe,
} from "@/lib/transactionFormatting";
import { getTransactions, type TransactionRow } from "@/lib/transactions";

type TransactionsPageProps = {
  searchParams: Promise<{
    timeframe?: string;
    start?: string;
    end?: string;
    type?: string;
    method?: string;
    q?: string;
    sort?: string;
    dir?: string;
    page?: string;
  }>;
};

// Jobber's own report defaults to showing 50 at a time for the same
// reason this does — a full year of transactions rendered as one giant
// HTML table is slow to generate and slow for the browser to paint, and
// on Vercel risks the page failing to load altogether on large ranges
// (e.g. YTD) even with maxDuration raised. Summary cards above the table
// still total the FULL filtered result set, not just the visible page —
// only the table body itself is paginated.
const ROWS_PER_PAGE = 50;

const FIELD = "mt-1 block rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm font-normal text-[#174734] outline-none focus:border-[#d4af37]";
const COLUMNS = "grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_120px_100px_minmax(0,1fr)_90px_90px_110px]";

const TIMEFRAME_OPTIONS: Array<{ value: TransactionTimeframe; label: string }> = [
  { value: "last-7-days", label: "Last 7 Days" },
  { value: "last-30-days", label: "Last 30 Days" },
  { value: "last-month", label: "Last Month" },
  { value: "this-month", label: "This Month" },
  { value: "last-90-days", label: "Last 90 Days" },
  { value: "ytd", label: "YTD" },
  { value: "custom", label: "Custom" },
];

function isSortField(value: string | undefined): value is TransactionSortField {
  return ["date", "client", "amount", "tip", "fee"].includes(value ?? "");
}

function getPhoenixToday(): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = Number(parts.find((p) => p.type === "year")?.value ?? 0);
  const month = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);

  return new Date(Date.UTC(year, month - 1, day));
}

function ErrorState({ message }: { message: string }) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px] space-y-5">
        <MoneyTabs on="payments" />

        <section className="rounded-2xl border border-red-200 bg-white p-4 shadow">
          <p className="font-bold text-red-700">Couldn&apos;t load payments</p>
          <p className="mt-2 text-sm text-[#6b705c]">{message}</p>
          <p className="mt-4 text-sm text-[#6b705c]">
            Try a narrower date range, or{" "}
            <Link href="/transactions" className="font-semibold text-[#9c7a20] hover:underline">
              reset to the default view
            </Link>
            .
          </p>
        </section>
      </div>
    </main>
  );
}

export default async function TransactionsPage({
  searchParams,
}: TransactionsPageProps) {
  const params = await searchParams;

  const timeframe: TransactionTimeframe = isTransactionTimeframe(params.timeframe)
    ? params.timeframe
    : "last-30-days";

  const { startDate, endDate } = getTransactionDateRange(
    timeframe,
    getPhoenixToday(),
    params.start,
    params.end
  );

  const type = params.type || "all";
  const method = params.method || "all";
  const search = params.q || "";
  const sortField: TransactionSortField = isSortField(params.sort) ? params.sort : "date";
  const sortDir: "asc" | "desc" = params.dir === "asc" ? "asc" : "desc";

  let rows: TransactionRow[];
  let typeOptions: string[];
  let methodOptions: string[];

  try {
    const result = await getTransactions({
      startDate,
      endDate,
      type,
      method,
      search,
      sortField,
      sortDir,
    });
    rows = result.rows;
    typeOptions = result.typeOptions;
    methodOptions = result.methodOptions;
  } catch (error) {
    console.error("Transactions page failed to load:", error);
    const message =
      error instanceof Error ? error.message : "An unknown error occurred.";
    return <ErrorState message={message} />;
  }

  const totals = rows.reduce(
    (acc, row) => {
      acc.amount += row.amount;
      acc.tip += row.tip;
      acc.fee += row.fee;
      return acc;
    },
    { amount: 0, tip: 0, fee: 0 }
  );

  const totalPages = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const requestedPage = Number(params.page ?? "1");
  const currentPage =
    Number.isFinite(requestedPage) && requestedPage >= 1
      ? Math.min(Math.trunc(requestedPage), totalPages)
      : 1;
  const pageStart = (currentPage - 1) * ROWS_PER_PAGE;
  const pageRows = rows.slice(pageStart, pageStart + ROWS_PER_PAGE);

  const exportParams = new URLSearchParams({
    start: startDate,
    end: endDate,
    type,
    method,
    q: search,
    sort: sortField,
    dir: sortDir,
  });

  function baseParams(): URLSearchParams {
    const p = new URLSearchParams({ timeframe, type, method });
    if (search) p.set("q", search);
    if (timeframe === "custom") {
      p.set("start", startDate);
      p.set("end", endDate);
    }
    p.set("sort", sortField);
    p.set("dir", sortDir);
    return p;
  }

  function sortHref(field: TransactionSortField): string {
    const nextDir: "asc" | "desc" =
      field === sortField && sortDir === "desc" ? "asc" : "desc";

    const p = baseParams();
    p.set("sort", field);
    p.set("dir", nextDir);
    // Changing sort re-shuffles which rows land on which page, so always
    // land back on page 1 rather than showing a now-meaningless page 3.

    return `/transactions?${p.toString()}`;
  }

  function pageHref(pageNumber: number): string {
    const p = baseParams();
    p.set("page", String(pageNumber));
    return `/transactions?${p.toString()}`;
  }

  function timeframeHref(value: TransactionTimeframe): string {
    const p = baseParams();
    p.set("timeframe", value);
    // Custom starts from the dates on screen.
    if (value === "custom") {
      p.set("start", startDate);
      p.set("end", endDate);
    } else {
      p.delete("start");
      p.delete("end");
    }
    return `/transactions?${p.toString()}`;
  }

  const sortLink = (field: TransactionSortField, label: string) => (
    <Link href={sortHref(field)} className="hover:text-[#174734]">
      {label}
      {sortIndicator(field)}
    </Link>
  );

  function sortIndicator(field: TransactionSortField): string {
    if (field !== sortField) return "";
    return sortDir === "asc" ? " ↑" : " ↓";
  }

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px] space-y-5">
        <MoneyTabs on="payments" />

        <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
          <form method="GET" className="flex flex-wrap items-end gap-2 p-4">
            <input type="hidden" name="sort" value={sortField} />
            <input type="hidden" name="dir" value={sortDir} />
            <input type="hidden" name="timeframe" value={timeframe} />

            <label className="min-w-[200px] flex-1 text-xs font-bold text-[#9c7a20]">
              Search
              <input type="text" name="q" defaultValue={search} placeholder="Customer or invoice #" className={`${FIELD} w-full`} />
            </label>
            {timeframe === "custom" && (
              <>
                <label className="text-xs font-bold text-[#9c7a20]">
                  Start
                  <input type="date" name="start" defaultValue={startDate} className={FIELD} />
                </label>
                <label className="text-xs font-bold text-[#9c7a20]">
                  End
                  <input type="date" name="end" defaultValue={endDate} className={FIELD} />
                </label>
              </>
            )}
            {[
              { label: "Type", name: "type", value: type, options: typeOptions },
              { label: "Paid With", name: "method", value: method, options: methodOptions },
            ].map((field) => (
              <label key={field.name} className="text-xs font-bold text-[#9c7a20]">
                {field.label}
                <select name={field.name} defaultValue={field.value} className={FIELD}>
                  <option value="all">All</option>
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button type="submit" className={buttonClass("primary")}>
              Filter
            </button>
            <a href={`/api/transactions/export?${exportParams.toString()}`} className={buttonClass("secondary")}>
              Export CSV
            </a>
          </form>

          <div className="flex flex-wrap gap-1.5 px-4 pb-4">
            {TIMEFRAME_OPTIONS.map((option) => (
              <Link
                key={option.value}
                href={timeframeHref(option.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  option.value === timeframe ? "bg-[#174734] text-white" : "border border-[#d9d4c6] bg-white hover:border-[#174734]"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>

          <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-2.5 text-sm text-[#6b705c]">
            {[
              [formatNumber(rows.length), rows.length === 1 ? "transaction" : "transactions"],
              [formatCurrencyPrecise(totals.amount), "collected"],
              [formatCurrencyPrecise(totals.tip), "in tips"],
              [formatCurrencyPrecise(totals.fee), "in processing fees"],
              [formatCurrencyPrecise(totals.amount - totals.fee), "after fees"],
            ].map(([value, label]) => (
              <span key={label}>
                <b className="text-[#174734]">{value}</b> {label}
              </span>
            ))}
          </p>

          {rows.length === 0 ? (
            <p className="p-8 text-center text-[#6b705c]">
              No payments match this filter.
            </p>
          ) : (
            <>
              <div className={`${COLUMNS} hidden border-y border-[#eee9dc] px-4 py-2 text-xs font-bold uppercase tracking-[0.06em] text-[#6b705c] lg:grid`}>
                {sortLink("client", "Customer")}
                <span>Invoice #</span>
                {sortLink("date", "Date")}
                <span>Type</span>
                <span>Paid With</span>
                <span className="text-right">{sortLink("tip", "Tip")}</span>
                <span className="text-right">{sortLink("fee", "Fee")}</span>
                <span className="text-right">{sortLink("amount", "Total")}</span>
              </div>
              <p className="flex flex-wrap gap-x-4 border-t border-[#eee9dc] px-4 py-2 text-xs font-bold text-[#6b705c] lg:hidden">
                Sort: {sortLink("date", "Date")} {sortLink("client", "Customer")} {sortLink("amount", "Total")} {sortLink("tip", "Tip")} {sortLink("fee", "Fee")}
              </p>
              <ul className="divide-y divide-[#f0ece2] border-t border-[#eee9dc] lg:border-t-0">
                {pageRows.map((row) => (
                  <li key={row.id} className={`${COLUMNS} grid px-4 py-2 text-sm`}>
                    {row.clientId ? (
                      <Link href={`/customers/${encodeURIComponent(row.clientId)}`} className="truncate font-semibold hover:underline">
                        {row.clientName}
                      </Link>
                    ) : (
                      <span className="truncate font-semibold">{row.clientName}</span>
                    )}
                    {/* Phone: everything but the name and total on one line. */}
                    <span className="order-3 col-span-2 text-xs text-[#6b705c] lg:hidden">
                      {[
                        formatDateOnly(row.date),
                        row.invoiceNumber && `#${row.invoiceNumber}`,
                        row.type !== "Payment" && row.type,
                        row.method,
                        row.tip !== 0 && `${formatCurrencyPrecise(row.tip)} tip`,
                        row.fee !== 0 && `${formatCurrencyPrecise(row.fee)} fee`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="hidden truncate text-[#6b705c] lg:block">{row.invoiceNumber || "-"}</span>
                    <span className="hidden text-[#6b705c] lg:block">{formatDateOnly(row.date)}</span>
                    <span className="hidden lg:block">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${row.type === "Payment" ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>{row.type}</span>
                    </span>
                    <span className="hidden truncate lg:block">{row.method}</span>
                    <span className="hidden text-right tabular-nums text-green-700 lg:block">{row.tip !== 0 ? formatCurrencyPrecise(row.tip) : "-"}</span>
                    <span className="hidden text-right tabular-nums text-red-700 lg:block">{row.fee !== 0 ? formatCurrencyPrecise(row.fee) : "-"}</span>
                    <span className="order-2 text-right font-bold tabular-nums lg:order-none">{formatCurrencyPrecise(row.amount)}</span>
                  </li>
                ))}
              </ul>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eee9dc] px-5 py-4">
                  <p className="text-sm text-[#6b705c]">
                    Showing {formatNumber(pageStart + 1)}–
                    {formatNumber(Math.min(pageStart + ROWS_PER_PAGE, rows.length))} of{" "}
                    {formatNumber(rows.length)}
                  </p>

                  <div className="flex items-center gap-2">
                    {currentPage > 1 ? (
                      <Link
                        href={pageHref(currentPage - 1)}
                        className="rounded-lg border border-[#d8d3c6] px-3 py-1.5 text-sm font-bold hover:border-[#d4af37]"
                      >
                        ← Prev
                      </Link>
                    ) : (
                      <span className="rounded-lg border border-[#eee9dc] px-3 py-1.5 text-sm font-bold text-[#c7c2b3]">
                        ← Prev
                      </span>
                    )}

                    <span className="px-2 text-sm font-semibold text-[#6b705c]">
                      Page {formatNumber(currentPage)} of {formatNumber(totalPages)}
                    </span>

                    {currentPage < totalPages ? (
                      <Link
                        href={pageHref(currentPage + 1)}
                        className="rounded-lg border border-[#d8d3c6] px-3 py-1.5 text-sm font-bold hover:border-[#d4af37]"
                      >
                        Next →
                      </Link>
                    ) : (
                      <span className="rounded-lg border border-[#eee9dc] px-3 py-1.5 text-sm font-bold text-[#c7c2b3]">
                        Next →
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
