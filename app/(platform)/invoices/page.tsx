export const dynamic = "force-dynamic";
export const revalidate = 0;

// Invoices hub -- this used to be the "Create Invoices" list (completed
// visits without a Jobber invoice yet), with the actual report of every
// invoice (this app's own + everything synced from Jobber) tucked away at
// /invoices/history. Ryan's ask: a report is what he reaches for first,
// with "create a new invoice" as a secondary action from there -- not the
// other way around. So this is now that report (former /invoices/history
// content, moved here), and /invoices/create holds the old
// completed-visits-needing-an-invoice list. See jobber_invoices' own
// header comment on why this table is the one place both invoicing paths
// (native + real Jobber) show up side by side.
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase-server";
import { escapeSearchValue } from "@/lib/searchUtils";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { Badge, EmptyState, PageHeader, buttonClass } from "@/app/components/ui";
import { ArrowLeftIcon, ChevronDownIcon, PlusIcon, SearchIcon } from "@/app/components/icons";

type InvoicesPageProps = {
  searchParams: Promise<{ page?: string; q?: string; show?: string }>;
};

type InvoiceRow = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  invoice_number: string | null;
  customer_name: string | null;
  subject: string | null;
  status: string | null;
  issue_date: string | null;
  due_date: string | null;
  total: number | string | null;
  jobber_web_uri: string | null;
};

const PAGE_SIZE = 40;

function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function formatDate(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

// Same normalize-then-title-case approach as customers/[id]/page.tsx's
// formatStatus/statusClasses -- has to handle two different vocabularies
// in the same column: real Jobber's upper-snake-case invoiceStatus
// ("AWAITING_PAYMENT", "BAD_DEBT") and native invoices' own lowercase
// "draft"/"sent"/"paid" (lib/payments.ts's mirror write).
function formatStatus(value: string | null): string {
  if (!value) return "Unknown";
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function statusClasses(status: string | null): string {
  const normalized = (status ?? "").toUpperCase();

  if (normalized.includes("PAID")) {
    return "bg-green-100 text-green-800";
  }

  if (
    normalized.includes("DRAFT") ||
    normalized.includes("PENDING") ||
    normalized.includes("AWAITING") ||
    normalized === "SENT"
  ) {
    return "bg-yellow-100 text-yellow-800";
  }

  if (normalized.includes("BAD_DEBT") || normalized.includes("COLLECTION")) {
    return "bg-red-100 text-red-800";
  }

  return "bg-[#f0f0ec] text-[#6b705c]";
}

type InvoiceView = "all" | "unpaid" | "overdue" | "paid" | "draft";
const INVOICE_VIEWS: InvoiceView[] = ["all", "unpaid", "overdue", "paid", "draft"];
const VIEW_LABEL: Record<InvoiceView, string> = {
  all: "All",
  unpaid: "Unpaid",
  overdue: "Overdue",
  paid: "Paid",
  draft: "Draft",
};

function buildInvoicesUrl(page: number, search: string, show: InvoiceView = "all"): string {
  const params = new URLSearchParams();

  if (search) {
    params.set("q", search);
  }

  if (show !== "all") {
    params.set("show", show);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();

  return query ? `/invoices?${query}` : "/invoices";
}

export default async function InvoicesPage({
  searchParams,
}: InvoicesPageProps) {
  const params = await searchParams;
  const search = String(params.q ?? "").trim();
  const show: InvoiceView = INVOICE_VIEWS.includes(params.show as InvoiceView)
    ? (params.show as InvoiceView)
    : "all";
  const todayPhoenix = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" }).format(new Date());

  // Unpaid/overdue come from the same outstanding_invoices view as the
  // Dashboard's Outstanding tile, so the numbers match.
  const [outstandingResult, paidCountResult, draftCountResult] = await Promise.all([
    supabaseServer.from("outstanding_invoices").select("jobber_invoice_id, due_date, outstanding_balance"),
    supabaseServer.from("jobber_invoices").select("jobber_invoice_id", { count: "exact", head: true }).ilike("status", "%paid%"),
    supabaseServer.from("jobber_invoices").select("jobber_invoice_id", { count: "exact", head: true }).ilike("status", "draft"),
  ]);
  const outstandingRows = (outstandingResult.data ?? []) as {
    jobber_invoice_id: string;
    due_date: string | null;
    outstanding_balance: number | string | null;
  }[];
  const balanceById = new Map(outstandingRows.map((r) => [r.jobber_invoice_id, toNumber(r.outstanding_balance)]));
  const overdueRows = outstandingRows.filter((r) => r.due_date && r.due_date.slice(0, 10) < todayPhoenix);
  const viewSummary: Record<InvoiceView, string> = {
    all: "",
    unpaid: `${outstandingRows.length} · ${formatCurrency(outstandingRows.reduce((t, r) => t + toNumber(r.outstanding_balance), 0))}`,
    overdue: `${overdueRows.length} · ${formatCurrency(overdueRows.reduce((t, r) => t + toNumber(r.outstanding_balance), 0))}`,
    paid: String(paidCountResult.count ?? 0),
    draft: String(draftCountResult.count ?? 0),
  };
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const currentPage =
    Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let invoicesQuery = supabaseServer
    .from("jobber_invoices")
    .select(
      "jobber_invoice_id, jobber_client_id, invoice_number, customer_name, subject, status, issue_date, due_date, total, jobber_web_uri",
      { count: "exact" }
    )
    .order("issue_date", { ascending: false, nullsFirst: false })
    .range(from, to);

  let noRowsForView = false;
  if (show === "unpaid" || show === "overdue") {
    const ids = (show === "unpaid" ? outstandingRows : overdueRows).map((r) => r.jobber_invoice_id);
    if (ids.length === 0) noRowsForView = true;
    else invoicesQuery = invoicesQuery.in("jobber_invoice_id", ids);
  } else if (show === "paid") {
    invoicesQuery = invoicesQuery.ilike("status", "%paid%");
  } else if (show === "draft") {
    invoicesQuery = invoicesQuery.ilike("status", "draft");
  }

  if (search) {
    const safeSearch = escapeSearchValue(search);

    invoicesQuery = invoicesQuery.or(
      [
        `customer_name.ilike.%${safeSearch}%`,
        `subject.ilike.%${safeSearch}%`,
        `invoice_number.ilike.%${safeSearch}%`,
      ].join(",")
    );
  }

  const { data, count, error } = noRowsForView
    ? { data: [], count: 0, error: null }
    : await invoicesQuery;

  const invoices = (data ?? []) as InvoiceRow[];
  const totalInvoices = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalInvoices / PAGE_SIZE));

  const previousPageUrl = buildInvoicesUrl(Math.max(1, currentPage - 1), search, show);
  const nextPageUrl = buildInvoicesUrl(Math.min(totalPages, currentPage + 1), search, show);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Look-and-feel pass (2026-12-21): header trimmed (old move-off-
            Jobber pages under More), quick filters, compact rows. */}
        <PageHeader
          kicker="Financial"
          title="Invoices"
          description="Every invoice, most recent first."
          actions={
            <>
              <Link href="/invoices/create" className={buttonClass("primary")}>
                <PlusIcon size={16} /> Create Invoices
              </Link>
              <Link href="/job-costs" className={buttonClass("secondary")}>
                Log Job Costs
              </Link>
              <details className="relative">
                <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  More <ChevronDownIcon size={16} />
                </summary>
                <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-[#ece8dc] bg-white py-1 shadow-lg">
                  <Link href="/job-costing-analytics" className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                    Job costing analytics
                  </Link>
                  <Link href="/invoices/routing" className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                    Invoicing routing
                  </Link>
                  <Link href="/invoices/migration" className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                    Move customers to native
                  </Link>
                </div>
              </details>
            </>
          }
        />

        <section className="space-y-3 rounded-2xl border border-[#ece8dc] bg-white p-4 shadow-sm">
          <form action="/invoices" method="GET" className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon size={16} className="pointer-events-none absolute left-3 top-[13px] z-10 text-[#8b8d82]" />
              <CustomerTypeahead
                name="q"
                defaultValue={search}
                placeholder="Search customer, subject, or invoice #..."
                navigateOnSelect={false}
                inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              />
            </div>
            {show !== "all" && <input type="hidden" name="show" value={show} />}
            <button type="submit" className={buttonClass("primary")}>
              Search
            </button>
            {search && (
              <Link href={buildInvoicesUrl(1, "", show)} className={buttonClass("secondary")}>
                Clear
              </Link>
            )}
          </form>

          <div className="flex flex-wrap gap-1.5">
            {INVOICE_VIEWS.map((view) => (
              <Link
                key={view}
                href={buildInvoicesUrl(1, search, view)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  show === view
                    ? view === "overdue"
                      ? "bg-red-700 text-white"
                      : "bg-[#174734] text-white"
                    : "border border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]"
                }`}
              >
                {VIEW_LABEL[view]}
                {viewSummary[view] && (
                  <span className={show === view ? "opacity-80" : "text-[#6b705c]"}>{viewSummary[view]}</span>
                )}
              </Link>
            ))}
          </div>
        </section>

        {error ? (
          <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
            <p className="font-bold text-red-700">Invoices could not be loaded</p>
            <p className="mt-1 text-sm text-red-600">{error.message}</p>
          </section>
        ) : invoices.length === 0 ? (
          <EmptyState
            icon="receipt"
            title={search ? "No invoices found for that search" : `No ${show === "all" ? "" : VIEW_LABEL[show].toLowerCase() + " "}invoices`}
            body={show === "overdue" || show === "unpaid" ? "Everything is paid up." : undefined}
          />
        ) : (
          <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
            <ul className="divide-y divide-[#f0ece2]">
              {invoices.map((invoice) => {
                const isNative = invoice.jobber_invoice_id.startsWith("native-");
                const balance = balanceById.get(invoice.jobber_invoice_id) ?? 0;
                const isOverdue =
                  balance > 0 && !!invoice.due_date && invoice.due_date.slice(0, 10) < todayPhoenix;
                const name = invoice.customer_name || "Unknown customer";

                return (
                  <li key={invoice.jobber_invoice_id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                      {invoice.jobber_client_id ? (
                        <Link
                          href={`/customers/${encodeURIComponent(invoice.jobber_client_id)}`}
                          className="block truncate font-semibold hover:underline"
                        >
                          {name}
                        </Link>
                      ) : (
                        <p className="truncate font-semibold">{name}</p>
                      )}
                      <p className="mt-0.5 truncate text-xs text-[#6b705c]">
                        #{invoice.invoice_number ?? "-"}
                        {invoice.subject ? ` · ${invoice.subject}` : ""}
                      </p>
                      <p className="text-xs text-[#6b705c]">
                        Issued {formatDate(invoice.issue_date)}
                        {invoice.due_date ? ` · Due ${formatDate(invoice.due_date)}` : ""}
                        {!isNative ? " · From Jobber" : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="font-semibold tabular-nums">{formatCurrency(toNumber(invoice.total))}</p>
                      {isOverdue ? (
                        <Badge tone="bad">Overdue · {formatCurrency(balance)} due</Badge>
                      ) : balance > 0 ? (
                        <Badge tone="warn">{formatCurrency(balance)} due</Badge>
                      ) : (
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClasses(invoice.status)}`}>
                          {formatStatus(invoice.status)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {totalInvoices > 0 && totalPages > 1 && (
          <nav className="flex items-center justify-between gap-3">
            {currentPage > 1 ? (
              <Link href={previousPageUrl} className={buttonClass("secondary")}>
                <ArrowLeftIcon size={16} /> Previous
              </Link>
            ) : (
              <span className={`${buttonClass("secondary")} pointer-events-none opacity-40`}>
                <ArrowLeftIcon size={16} /> Previous
              </span>
            )}
            <p className="text-sm font-semibold text-[#6b705c]">
              Page {Math.min(currentPage, totalPages)} of {totalPages}
            </p>
            {currentPage < totalPages ? (
              <Link href={nextPageUrl} className={buttonClass("primary")}>
                Next <ArrowLeftIcon size={16} className="rotate-180" />
              </Link>
            ) : (
              <span className={`${buttonClass("primary")} pointer-events-none opacity-40`}>
                Next <ArrowLeftIcon size={16} className="rotate-180" />
              </span>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
