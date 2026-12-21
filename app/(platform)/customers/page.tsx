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

const PAGE_SIZE = 30;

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

function formatAddress(customer: {
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
}): string | null {
  const street = [customer.address_line_1, customer.address_line_2]
    .filter(Boolean)
    .join(" ");

  const cityStateZip = [
    customer.city,
    [customer.state, customer.postal_code].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  const full = [street, cityStateZip].filter(Boolean).join(", ");

  return full || null;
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

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#9c7a20]">
              Customer Database
            </p>

            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Customers
            </h1>


            <div className="mt-3 flex items-center gap-2 text-sm text-[#6b705c]">
              <span className="h-3 w-3 rounded-full border-2 border-[#174734] bg-[#eef4ee]" />
              <span>
                Highlighted cards have an active recurring service
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap gap-3">
              <Link
                href="/customers/new"
                className="rounded-xl bg-[#174734] px-5 py-3 text-center text-sm font-bold text-white transition hover:bg-[#226246]"
              >
                + Add Customer
              </Link>

              <Link
                href="/customers/duplicates"
                className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
              >
                Find Duplicates
              </Link>

              <Link
                href="/"
                className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
              >
                Home
              </Link>
            </div>

            <p className="text-xs text-[#6b705c]">
              Last synced {formatDate(lastSyncedAt)}
            </p>
          </div>
        </header>

        <section className="mt-8 rounded-3xl bg-white p-6 shadow">
          <form
            action="/customers"
            method="get"
            className="flex flex-col gap-3 sm:flex-row"
          >
            <label
              htmlFor="customer-search"
              className="sr-only"
            >
              Search customers
            </label>

            <CustomerTypeahead
              id="customer-search"
              name="search"
              defaultValue={search}
              placeholder="Search name, email, phone, company, city..."
              navigateOnSelect
              className="min-w-0 flex-1"
              inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white px-4 py-3 text-[#174734] outline-none transition placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />

            {filter !== "all" && (
              <input type="hidden" name="filter" value={filter} />
            )}

            <button
              type="submit"
              className="rounded-xl bg-[#174734] px-6 py-3 font-bold text-white transition hover:bg-[#226246]"
            >
              Search
            </button>

            {search && (
              <Link
                href="/customers"
                className="rounded-xl border border-[#d9d4c6] px-6 py-3 text-center font-bold transition hover:bg-[#f7f6f1]"
              >
                Clear
              </Link>
            )}
          </form>
        </section>

        <section className="mt-6 flex flex-wrap gap-2">
          {BASE_FILTER_OPTIONS.map((option) => (
            <Link
              key={option.key}
              href={buildCustomersUrl(1, search, option.key, tag)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                filter === option.key
                  ? "bg-[#174734] text-white"
                  : "border border-[#d9d4c6] bg-white text-[#174734] hover:bg-[#f7f6f1]"
              }`}
            >
              {option.label}
            </Link>
          ))}
        </section>

        <section className="mt-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm font-semibold text-[#6b705c]">
            By service:
          </span>

          {CATEGORY_FILTER_OPTIONS.map((option) => (
            <Link
              key={option.key}
              href={buildCustomersUrl(1, search, option.key, tag)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                filter === option.key
                  ? "bg-[#9c7a20] text-white"
                  : "border border-[#e3ded1] bg-white text-[#9c7a20] hover:bg-[#faf4e3]"
              }`}
            >
              {option.label}
            </Link>
          ))}
        </section>

        {usedTags.length > 0 && (
          <section className="mt-3 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-semibold text-[#6b705c]">By tag:</span>
            {usedTags.map((t) => (
              <Link
                key={t}
                href={buildCustomersUrl(1, search, filter, tag === t ? "" : t)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${tagClass(t)} ${
                  tag === t ? "ring-2 ring-[#174734]" : ""
                }`}
              >
                {t}
              </Link>
            ))}
          </section>
        )}

        <section className="mt-3">
          <Link
            href={buildCustomersUrl(1, search, "canceled", tag)}
            className={`text-xs font-semibold underline ${
              filter === "canceled" ? "text-red-700" : "text-[#9c9684] hover:text-[#6b705c]"
            }`}
          >
            {filter === "canceled"
              ? "Viewing permanently canceled customers"
              : "View permanently canceled customers"}
          </Link>
        </section>

        <section className="mt-6">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold">
              Showing {firstCustomerNumber}-{lastCustomerNumber} of{" "}
              {totalCustomers} customer
              {totalCustomers === 1 ? "" : "s"}
            </p>

            {search && (
              <p className="text-sm text-[#6b705c]">
                Search results for &quot;{search}&quot;
              </p>
            )}
          </div>

          {error ? (
            <div className="rounded-3xl border border-red-200 bg-white p-8 shadow">
              <h2 className="text-2xl font-bold text-red-700">
                Customers could not be loaded
              </h2>

              <p className="mt-3 text-red-600">
                {error.message}
              </p>
            </div>
          ) : customers.length === 0 ? (
            <div className="rounded-3xl bg-white p-5 shadow sm:p-8">
              <h2 className="text-2xl font-bold">
                No customers found
              </h2>

              <p className="mt-2 text-[#6b705c]">
                {search
                  ? "Try a different name, email address, phone number, company, or city."
                  : "Run the Jobber customer sync to load customer records."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {customers.map((customer) => {
                const customerName =
                  customer.full_name ||
                  [customer.first_name, customer.last_name]
                    .filter(Boolean)
                    .join(" ") ||
                  customer.company_name ||
                  "Unnamed Customer";

                const address = formatAddress(customer);

                const recurringCategories = recurringMap.get(
                  customer.jobber_client_id
                );
                const isRecurring = Boolean(
                  recurringCategories && recurringCategories.length > 0
                );

                const estimatedProfit = profitMap.get(
                  customer.jobber_client_id
                );

                return (
                  <Link
                    key={customer.id}
                    href={`/customers/${encodeURIComponent(
                      customer.jobber_client_id
                    )}`}
                    className={`block rounded-2xl border p-4 shadow transition hover:-translate-y-1 hover:shadow-lg ${
                      isRecurring
                        ? "border-[#174734] bg-[#eef4ee] hover:border-[#174734]"
                        : "border-transparent bg-white hover:border-[#d4af37]"
                    }`}
                  >
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-bold">
                        {customerName}
                      </h2>

                      {customer.company_name &&
                        customer.company_name !== customerName && (
                          <p className="mt-0.5 truncate text-xs text-[#6b705c]">
                            {customer.company_name}
                          </p>
                        )}

                      {activeHoldLabel(customer.jobber_client_id) && (
                        <p className="mt-1.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          {activeHoldLabel(customer.jobber_client_id)}
                        </p>
                      )}

                      {(tagsByClient.get(customer.jobber_client_id) ?? []).length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {(tagsByClient.get(customer.jobber_client_id) ?? []).map((t) => (
                            <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tagClass(t)}`}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 space-y-2 text-xs">
                      <div>
                        <p className="font-bold">Email</p>
                        <p className="mt-1 break-words text-[#6b705c]">
                          {customer.email || "No email"}
                        </p>
                      </div>

                      <div>
                        <p className="font-bold">Phone</p>
                        <p className="mt-1 text-[#6b705c]">
                          {formatPhone(customer.phone)}
                        </p>
                      </div>

                      {address && (
                        <div>
                          <p className="font-bold">Address</p>
                          <p className="mt-1 text-[#6b705c]">
                            {address}
                          </p>
                        </div>
                      )}
                    </div>

                    {(isRecurring || estimatedProfit !== undefined) && (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#d7e3d9] pt-3">
                        {isRecurring ? (
                          <span className="w-fit rounded-full bg-[#174734] px-2 py-1 text-[10px] font-bold text-white">
                            {formatCategoryBadge(recurringCategories ?? [])}
                          </span>
                        ) : (
                          <span />
                        )}

                        {estimatedProfit !== undefined && (
                          <span
                            className={`text-xs font-bold ${
                              estimatedProfit >= 0
                                ? "text-green-700"
                                : "text-red-600"
                            }`}
                          >
                            {new Intl.NumberFormat("en-US", {
                              style: "currency",
                              currency: "USD",
                              maximumFractionDigits: 0,
                            }).format(estimatedProfit)}{" "}
                            profit
                          </span>
                        )}
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {totalCustomers > 0 && (
          <nav
            aria-label="Customer pagination"
            className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl bg-white p-5 shadow sm:flex-row"
          >
            {currentPage > 1 ? (
              <Link
                href={previousPageUrl}
                className="w-full rounded-xl border border-[#d9d4c6] px-5 py-3 text-center font-bold transition hover:bg-[#f7f6f1] sm:w-auto"
              >
                Previous
              </Link>
            ) : (
              <span className="w-full cursor-not-allowed rounded-xl border border-[#e6e2d8] px-5 py-3 text-center font-bold text-[#aaa99f] sm:w-auto">
                â† Previous
              </span>
            )}

            <p className="font-semibold">
              Page {Math.min(currentPage, totalPages)} of {totalPages}
            </p>

            {currentPage < totalPages ? (
              <Link
                href={nextPageUrl}
                className="w-full rounded-xl bg-[#174734] px-5 py-3 text-center font-bold text-white transition hover:bg-[#226246] sm:w-auto"
              >
                Next
              </Link>
            ) : (
              <span className="w-full cursor-not-allowed rounded-xl bg-[#d5d5cf] px-5 py-3 text-center font-bold text-white sm:w-auto">
                Next â†’
              </span>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
