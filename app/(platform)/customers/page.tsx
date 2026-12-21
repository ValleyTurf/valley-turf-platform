export const dynamic = "force-dynamic";
export const revalidate = 0;

import { fetchTagsByClient, listAllTags } from "@/lib/customerTags";
import { fetchHoldsByClient } from "@/lib/vacationHoldData";
import { formatHoldRange, holdStatus } from "@/lib/vacationHoldLogic";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { tagClass } from "@/lib/customerTagsLogic";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase-server";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { escapeSearchValue } from "@/lib/searchUtils";
import { startEarly } from "@/lib/startEarly";
import { Badge, EmptyState, PageHeader, buttonClass } from "@/app/components/ui";
import { ArrowLeftIcon, PlusIcon, SearchIcon } from "@/app/components/icons";

type CustomersPageProps = {
  searchParams: Promise<{
    search?: string;
    page?: string;
    filter?: string;
    tag?: string;
  }>;
};

type Customer = {
  id: string;
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  last_synced_at: string | null;
  permanently_canceled_at: string | null;
  permanently_canceled_reason: string | null;
};

type RecurringCustomer = {
  jobber_client_id: string;
  recurring_categories: string[] | null;
};

type ProfitSummary = {
  jobber_client_id: string;
  total_estimated_profit: number | string | null;
};

type RecurringFilter = "all" | "recurring" | "non-recurring" | string;

const BASE_FILTER_OPTIONS: { key: RecurringFilter; label: string }[] = [
  { key: "all", label: "All Customers" },
  { key: "recurring", label: "Recurring Only" },
  { key: "non-recurring", label: "Non-Recurring Only" },
];

const CATEGORY_FILTER_OPTIONS: {
  key: string;
  label: string;
  category: string;
}[] = [
  {
    key: "monthly-maintenance",
    label: "Monthly Maintenance",
    category: "Monthly Maintenance",
  },
  {
    key: "quarterly-cleaning",
    label: "Quarterly Cleaning",
    category: "Quarterly Cleaning",
  },
  {
    key: "bimonthly-cleaning",
    label: "Bimonthly Cleaning",
    category: "Bimonthly Cleaning",
  },
  {
    key: "semi-annual-cleaning",
    label: "Semi-Annual Cleaning",
    category: "Semi-Annual Cleaning",
  },
  {
    key: "weekly-maintenance",
    label: "Weekly Maintenance",
    category: "Weekly Maintenance",
  },
  {
    key: "spray-only",
    label: "Spray Only",
    category: "Spray Only",
  },
];

// "canceled" isn't a peer of BASE_FILTER_OPTIONS/CATEGORY_FILTER_OPTIONS
// (Ryan, 2026-10-11: permanently canceled customers shouldn't show on
// "any list of customers I pull") -- it's a deliberately separate,
// rarely-used view for finding someone to restore, kept out of the
// main filter pill rows and reached only via the small link rendered
// near them. Still needs to be in VALID_FILTER_KEYS so ?filter=canceled
// isn't silently reset back to "all".
const VALID_FILTER_KEYS = [
  ...BASE_FILTER_OPTIONS.map((option) => option.key),
  ...CATEGORY_FILTER_OPTIONS.map((option) => option.key),
  "canceled",
];

const PAGE_SIZE = 50;

function formatPhone(phone: string | null): string {
  if (!phone) {
    return "No phone";
  }

  const digits = phone.replace(/\D/g, "");

  const normalized =
    digits.length === 11 && digits.startsWith("1")
      ? digits.slice(1)
      : digits;

  if (normalized.length !== 10) {
    return phone;
  }

  return `(${normalized.slice(0, 3)}) ${normalized.slice(
    3,
    6
  )}-${normalized.slice(6)}`;
}

function formatDate(value: string | null): string {
  if (!value) {
    return "Not synced";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not synced";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function buildCustomersUrl(
  page: number,
  search: string,
  filter: RecurringFilter,
  tag = ""
): string {
  const params = new URLSearchParams();

  if (search) {
    params.set("search", search);
  }

  if (tag) {
    params.set("tag", tag);
  }

  if (filter !== "all") {
    params.set("filter", filter);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();

  return query ? `/customers?${query}` : "/customers";
}

function formatCategoryBadge(categories: string[]): string {
  if (categories.length === 0) {
    return "Recurring";
  }

  if (categories.length === 1) {
    return categories[0];
  }

  return `${categories[0]} +${categories.length - 1} more`;
}

export default async function CustomersPage({
  searchParams,
}: CustomersPageProps) {
  const params = await searchParams;

  const search = String(params.search ?? "").trim();
  // Customer tag filter (migration 139).
  const tag = String(params.tag ?? "").trim().slice(0, 30);

  const filter = (VALID_FILTER_KEYS.includes(params.filter ?? "")
    ? params.filter
    : "all") as RecurringFilter;

  const requestedPage = Number.parseInt(params.page ?? "1", 10);

  const currentPage =
    Number.isFinite(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;

  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  // Speed (2026-12-21): everything that doesn't depend on another read
  // starts at once; the customer list itself only waits for the recurring
  // list when a recurring filter is picked.
  const recurringAndProfitEarly = startEarly(Promise.all([
    supabaseServer
      .from("recurring_customers")
      .select("jobber_client_id, recurring_categories"),
    supabaseServer
      .from("customer_profit_summary")
      .select("jobber_client_id, total_estimated_profit"),
  ]));
  const usedTagsEarly = startEarly(listAllTags({ includeSuggestions: false }));
  const latestSyncEarly = startEarly(
    supabaseServer
      .from("customers")
      .select("last_synced_at")
      .order("last_synced_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle()
  );

  let query = supabaseServer
    .from("customers")
    .select(
      `
        id,
        jobber_client_id,
        full_name,
        first_name,
        last_name,
        company_name,
        email,
        phone,
        address_line_1,
        address_line_2,
        city,
        state,
        postal_code,
        last_synced_at,
        permanently_canceled_at,
        permanently_canceled_reason
      `,
      {
        count: "exact",
      }
    )
    .order("full_name", {
      ascending: true,
      nullsFirst: false,
    });

  if (search) {
    const safeSearch = escapeSearchValue(search);

    query = query.or(
      [
        `full_name.ilike.%${safeSearch}%`,
        `first_name.ilike.%${safeSearch}%`,
        `last_name.ilike.%${safeSearch}%`,
        `company_name.ilike.%${safeSearch}%`,
        `email.ilike.%${safeSearch}%`,
        `phone.ilike.%${safeSearch}%`,
        `city.ilike.%${safeSearch}%`,
        `state.ilike.%${safeSearch}%`,
      ].join(",")
    );
  }

  // Permanently canceled customers (migration 092) are hidden from
  // every ordinary view by default -- "canceled" is the one filter
  // value that flips this around, for finding someone to restore.
  if (filter === "canceled") {
    query = query.not("permanently_canceled_at", "is", null);
  } else {
    query = query.is("permanently_canceled_at", null);
  }

  let noResultsForFilter = false;

  if (tag) {
    query = query.contains("tags", [tag]);
  }

  const needsRecurringIds =
    filter === "recurring" ||
    filter === "non-recurring" ||
    CATEGORY_FILTER_OPTIONS.some((option) => option.key === filter);
  const pageQueryEarly = needsRecurringIds ? null : startEarly(query.range(from, to));

  const [recurringResult, profitResult] = await recurringAndProfitEarly;

  const recurringCustomers = (recurringResult.data ??
    []) as RecurringCustomer[];

  const recurringMap = new Map<string, string[]>(
    recurringCustomers.map((row) => [
      row.jobber_client_id,
      row.recurring_categories ?? [],
    ])
  );

  const recurringIds = recurringCustomers.map((row) => row.jobber_client_id);

  const profitMap = new Map<string, number>(
    ((profitResult.data ?? []) as ProfitSummary[]).map((row) => [
      row.jobber_client_id,
      Number(row.total_estimated_profit ?? 0),
    ])
  );

  if (filter === "recurring") {
    if (recurringIds.length === 0) {
      noResultsForFilter = true;
    } else {
      query = query.in("jobber_client_id", recurringIds);
    }
  } else if (filter === "non-recurring") {
    if (recurringIds.length > 0) {
      const idList = recurringIds.map((id) => `"${id}"`).join(",");
      query = query.not("jobber_client_id", "in", `(${idList})`);
    }
  } else {
    const matchedCategory = CATEGORY_FILTER_OPTIONS.find(
      (option) => option.key === filter
    );

    if (matchedCategory) {
      const categoryIds = recurringCustomers
        .filter((row) =>
          (row.recurring_categories ?? []).includes(matchedCategory.category)
        )
        .map((row) => row.jobber_client_id);

      if (categoryIds.length === 0) {
        noResultsForFilter = true;
      } else {
        query = query.in("jobber_client_id", categoryIds);
      }
    }
  }

  const { data, count, error } = noResultsForFilter
    ? { data: [], count: 0, error: null }
    : await (pageQueryEarly ?? query.range(from, to));

  const customers = (data ?? []) as Customer[];
  const holdToday = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const [tagsByClient, usedTags, holdsByClient] = await Promise.all([
    fetchTagsByClient(customers.map((c) => c.jobber_client_id)),
    usedTagsEarly,
    fetchHoldsByClient(holdToday, customers.map((c) => c.jobber_client_id)),
  ]);
  // Vacation hold (migration 140): "On hold Dec 20 - Jan 5" on the card
  // while it's running.
  const activeHoldLabel = (clientId: string): string | null => {
    const hold = (holdsByClient.get(clientId) ?? []).find((h) => holdStatus(h, holdToday) === "active");
    return hold ? `On hold ${formatHoldRange(hold, holdToday)}` : null;
  };
  const totalCustomers = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCustomers / PAGE_SIZE));

  const { data: latestSyncRow } = await latestSyncEarly;

  const lastSyncedAt = latestSyncRow?.last_synced_at ?? null;

  const firstCustomerNumber =
    totalCustomers === 0 ? 0 : from + 1;

  const lastCustomerNumber =
    totalCustomers === 0
      ? 0
      : Math.min(from + customers.length, totalCustomers);

  const previousPageUrl = buildCustomersUrl(
    Math.max(1, currentPage - 1),
    search,
    filter,
    tag
  );

  const nextPageUrl = buildCustomersUrl(
    Math.min(totalPages, currentPage + 1),
    search,
    filter,
    tag
  );

  const currencyNoCents = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Look-and-feel pass (2026-12-21): compact list instead of big
            cards, one search box, header buttons trimmed. */}
        <PageHeader
          kicker="Customers"
          title="Customers"
          description={`${totalCustomers.toLocaleString("en-US")} ${filter === "canceled" ? "canceled " : ""}customer${totalCustomers === 1 ? "" : "s"} · last synced ${formatDate(lastSyncedAt)}`}
          actions={
            <>
              <Link href="/customers/new" className={buttonClass("primary")}>
                <PlusIcon size={16} /> Add Customer
              </Link>
              <Link href="/customers/duplicates" className={buttonClass("secondary")}>
                Find Duplicates
              </Link>
            </>
          }
        />

        <section className="space-y-3 rounded-2xl border border-[#ece8dc] bg-white p-4 shadow-sm">
          <form action="/customers" method="get" className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="customer-search" className="sr-only">
              Search customers
            </label>
            <div className="relative min-w-0 flex-1">
              <SearchIcon
                size={16}
                className="pointer-events-none absolute left-3 top-[13px] z-10 text-[#8b8d82]"
              />
              <CustomerTypeahead
                id="customer-search"
                name="search"
                defaultValue={search}
                placeholder="Search name, email, phone, company, city..."
                navigateOnSelect
                inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white py-2.5 pl-9 pr-4 text-sm text-[#174734] outline-none transition placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              />
            </div>
            {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
            {tag && <input type="hidden" name="tag" value={tag} />}
            <button type="submit" className={buttonClass("primary")}>
              Search
            </button>
            {search && (
              <Link href={buildCustomersUrl(1, "", filter, tag)} className={buttonClass("secondary")}>
                Clear
              </Link>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {BASE_FILTER_OPTIONS.map((option) => (
              <Link
                key={option.key}
                href={buildCustomersUrl(1, search, option.key, tag)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === option.key
                    ? "bg-[#174734] text-white"
                    : "border border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]"
                }`}
              >
                {option.label}
              </Link>
            ))}
            <span className="mx-1 h-4 w-px bg-[#e3ded1]" aria-hidden="true" />
            {CATEGORY_FILTER_OPTIONS.map((option) => (
              <Link
                key={option.key}
                href={buildCustomersUrl(1, search, option.key, tag)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === option.key
                    ? "bg-[#9c7a20] text-white"
                    : "border border-[#e3ded1] bg-white text-[#9c7a20] hover:border-[#9c7a20]"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>

          {usedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-[#6b705c]">Tags:</span>
              {usedTags.map((t) => (
                <Link
                  key={t}
                  href={buildCustomersUrl(1, search, filter, tag === t ? "" : t)}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tagClass(t)} ${
                    tag === t ? "ring-2 ring-[#174734]" : ""
                  }`}
                >
                  {t}
                </Link>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0ece2] pt-3 text-xs">
            <p className="font-semibold text-[#6b705c]">
              {totalCustomers === 0
                ? "No customers"
                : `Showing ${firstCustomerNumber}-${lastCustomerNumber} of ${totalCustomers.toLocaleString("en-US")}`}
              {search ? ` for "${search}"` : ""}
            </p>
            <Link
              href={buildCustomersUrl(1, search, filter === "canceled" ? "all" : "canceled", tag)}
              className={`font-semibold underline ${
                filter === "canceled" ? "text-red-700" : "text-[#9c9684] hover:text-[#6b705c]"
              }`}
            >
              {filter === "canceled" ? "Back to active customers" : "Permanently canceled customers"}
            </Link>
          </div>
        </section>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-red-700">Customers could not be loaded</h2>
            <p className="mt-2 text-sm text-red-600">{error.message}</p>
          </div>
        ) : customers.length === 0 ? (
          <EmptyState
            icon="users"
            title="No customers found"
            body={
              search
                ? "Try a different name, email address, phone number, company, or city."
                : "Nothing matches these filters."
            }
          />
        ) : (
          <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
            <div className="hidden grid-cols-[minmax(0,2.2fr)_140px_minmax(0,1.2fr)_minmax(0,1.3fr)_100px] gap-4 border-b border-[#ece8dc] bg-[#faf9f4] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#6b705c] md:grid">
              <span>Customer</span>
              <span>Phone</span>
              <span>City</span>
              <span>Service</span>
              <span className="text-right">Profit</span>
            </div>

            <ul className="divide-y divide-[#f0ece2]">
              {customers.map((customer) => {
                const customerName =
                  customer.full_name ||
                  [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
                  customer.company_name ||
                  "Unnamed Customer";
                const recurringCategories = recurringMap.get(customer.jobber_client_id);
                const isRecurring = Boolean(recurringCategories && recurringCategories.length > 0);
                const estimatedProfit = profitMap.get(customer.jobber_client_id);
                const holdLabel = activeHoldLabel(customer.jobber_client_id);
                const customerTags = tagsByClient.get(customer.jobber_client_id) ?? [];
                const cityLine = [customer.city, customer.state].filter(Boolean).join(", ");
                const phoneText = customer.phone ? formatPhone(customer.phone) : null;

                return (
                  <li key={customer.id}>
                    <Link
                      href={`/customers/${encodeURIComponent(customer.jobber_client_id)}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 transition hover:bg-[#faf9f4] md:grid-cols-[minmax(0,2.2fr)_140px_minmax(0,1.2fr)_minmax(0,1.3fr)_100px] md:px-5"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate font-semibold">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${isRecurring ? "bg-[#174734]" : "bg-[#d9d4c6]"}`}
                            title={isRecurring ? "Active recurring service" : "No recurring service"}
                          />
                          <span className="truncate">{customerName}</span>
                        </p>
                        {(customer.company_name && customer.company_name !== customerName) ||
                        holdLabel ||
                        customerTags.length > 0 ? (
                          <div className="mt-1 flex flex-wrap items-center gap-1 pl-4">
                            {customer.company_name && customer.company_name !== customerName && (
                              <span className="truncate text-xs text-[#6b705c]">{customer.company_name}</span>
                            )}
                            {holdLabel && <Badge tone="warn">{holdLabel}</Badge>}
                            {customerTags.map((t) => (
                              <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tagClass(t)}`}>
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <p className="mt-0.5 truncate pl-4 text-xs text-[#6b705c] md:hidden">
                          {[cityLine, phoneText].filter(Boolean).join(" · ") || "No phone or city"}
                        </p>
                      </div>

                      <span className="hidden text-sm tabular-nums text-[#3f4536] md:block">
                        {phoneText ?? <span className="text-[#b5b2a5]">No phone</span>}
                      </span>
                      <span className="hidden truncate text-sm text-[#3f4536] md:block">
                        {cityLine || <span className="text-[#b5b2a5]">-</span>}
                      </span>
                      <span className="hidden min-w-0 md:block">
                        {isRecurring ? (
                          <span className="inline-block max-w-full truncate rounded-full bg-[#eef4ee] px-2.5 py-0.5 text-xs font-semibold text-[#174734]">
                            {formatCategoryBadge(recurringCategories ?? [])}
                          </span>
                        ) : (
                          <span className="text-xs text-[#b5b2a5]">One-time / none</span>
                        )}
                      </span>
                      <span
                        className={`text-right text-sm font-semibold tabular-nums ${
                          estimatedProfit === undefined
                            ? "text-[#b5b2a5]"
                            : estimatedProfit >= 0
                              ? "text-green-700"
                              : "text-red-600"
                        }`}
                      >
                        {estimatedProfit === undefined ? "-" : currencyNoCents.format(estimatedProfit)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {totalCustomers > 0 && totalPages > 1 && (
          <nav aria-label="Customer pagination" className="flex items-center justify-between gap-3">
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
