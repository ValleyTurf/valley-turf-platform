export const dynamic = "force-dynamic";
export const revalidate = 0;

import type { ReactNode } from "react";
import Link from "@/app/components/Link";
import { CARD, CardRow, OpenCard, Panel, SectionTabs } from "@/app/components/Cards";
import { StatTile } from "@/app/components/ui";
import type { IconName } from "@/app/components/icons";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { selectByIds } from "@/lib/selectByIds";
import { phoenixToday } from "@/lib/phoenixDate";
import { yearOverYear, yearOverYearRange } from "@/lib/yearOverYear";
import {
  cityName,
  summarizeCustomers,
  summarizeGroups,
  zipCode,
  type GroupCustomer,
  type GroupSummary,
  type InvoiceRow,
} from "@/lib/marketSummary";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatDateOnly as formatDate,
} from "@/lib/format";
import {
  fetchOverheadCosts,
  calculateOverheadForRange,
} from "@/lib/overhead";

type MarketInvoice = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  issue_date: string | null;
  invoice_total: number | string;
  outstanding_balance: number | string;
};

type DashboardPayment = {
  amount: number | string;
  payment_date: string | null;
  tip_amount: number | string | null;
};

type DashboardPaymentFee = {
  fee_amount: number | string;
  surcharge_amount: number | string;
  entry_date: string | null;
};

// Tier 1 Stage 6 -- the native counterpart to DashboardPaymentFee, from
// the payments table (migration 044/045) rather than jobber_payment_fees.
// No surcharge concept here (that's a Jobber-specific line item); Stripe
// just has one fee figure per charge.
type NativeProcessingFee = {
  fee_amount: number | string | null;
};

type MarketCustomer = {
  jobber_client_id: string;
  full_name: string | null;
  company_name: string | null;
  city: string | null;
  postal_code: string | null;
};

const TOP = 10;

type Timeframe =
  | "last-7-days"
  | "last-month"
  | "this-month"
  | "last-90-days"
  | "ytd"
  | "custom";

type MarketMode = "zip" | "city";

type RevenuePageProps = {
  searchParams: Promise<{
    timeframe?: string;
    market?: string;
    // "all" ranks customers by everything they were ever invoiced.
    top?: string;
    start?: string;
    end?: string;
  }>;
};

type CustomerFinancial = {
  jobber_client_id: string;
  customer_name: string | null;
  invoice_count: number | string;
  lifetime_invoiced: number | string;
};

type ForecastMonth = {
  month: string;
  recurring_revenue_projected: number | string;
  seasonal_one_off_estimate: number | string;
  projected_total_revenue: number | string;
};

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
  const month = Number(parts.find((part) => part.type === "month")?.value ?? 1);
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
    "custom",
  ].includes(value ?? "");
}

function isMarketMode(value: string | undefined): value is MarketMode {
  return value === "zip" || value === "city";
}

function getDateRange(
  timeframe: Timeframe,
  customStart?: string,
  customEnd?: string,
): { startDate: string; endDate: string; label: string } {
  const today = getPhoenixToday();
  let start = new Date(today);
  let end = new Date(today);

  if (timeframe === "last-7-days") {
    start.setUTCDate(start.getUTCDate() - 6);
  } else if (timeframe === "last-month") {
    start = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1),
    );
    end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  } else if (timeframe === "this-month") {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  } else if (timeframe === "last-90-days") {
    start.setUTCDate(start.getUTCDate() - 89);
  } else if (timeframe === "ytd") {
    start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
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

    if (start > end) {
      [start, end] = [end, start];
    }
  }

  const startDate = formatDateInput(start);
  const endDate = formatDateInput(end);
  const label = `${formatDate(startDate)} – ${formatDate(endDate)}`;

  return { startDate, endDate, label };
}


function getPreviousDateRange(
  timeframe: Timeframe,
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string; label: string } {
  const currentStart = new Date(`${startDate}T00:00:00Z`);
  const currentEnd = new Date(`${endDate}T00:00:00Z`);

  let previousStart = new Date(currentStart);
  let previousEnd = new Date(currentEnd);

  if (timeframe === "last-month") {
    previousStart = new Date(
      Date.UTC(currentStart.getUTCFullYear(), currentStart.getUTCMonth() - 1, 1),
    );
    previousEnd = new Date(
      Date.UTC(currentStart.getUTCFullYear(), currentStart.getUTCMonth(), 0),
    );
  } else if (timeframe === "this-month") {
    previousStart = new Date(
      Date.UTC(currentStart.getUTCFullYear(), currentStart.getUTCMonth() - 1, 1),
    );
    previousEnd = new Date(
      Date.UTC(
        currentStart.getUTCFullYear(),
        currentStart.getUTCMonth() - 1,
        currentEnd.getUTCDate(),
      ),
    );

    const lastDayOfPreviousMonth = new Date(
      Date.UTC(currentStart.getUTCFullYear(), currentStart.getUTCMonth(), 0),
    );

    if (previousEnd > lastDayOfPreviousMonth) {
      previousEnd = lastDayOfPreviousMonth;
    }
  } else if (timeframe === "ytd") {
    previousStart = new Date(
      Date.UTC(currentStart.getUTCFullYear() - 1, 0, 1),
    );
    previousEnd = new Date(
      Date.UTC(
        currentEnd.getUTCFullYear() - 1,
        currentEnd.getUTCMonth(),
        currentEnd.getUTCDate(),
      ),
    );
  } else {
    const dayCount =
      Math.floor(
        (currentEnd.getTime() - currentStart.getTime()) / 86_400_000,
      ) + 1;

    previousEnd = new Date(currentStart);
    previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);

    previousStart = new Date(previousEnd);
    previousStart.setUTCDate(previousStart.getUTCDate() - dayCount + 1);
  }

  const previousStartDate = formatDateInput(previousStart);
  const previousEndDate = formatDateInput(previousEnd);

  return {
    startDate: previousStartDate,
    endDate: previousEndDate,
    label: `${formatDate(previousStartDate)} – ${formatDate(previousEndDate)}`,
  };
}

function calculatePercentChange(
  currentValue: number,
  previousValue: number,
): number | null {
  if (previousValue === 0) {
    return currentValue === 0 ? 0 : null;
  }

  return (currentValue - previousValue) / previousValue;
}

function changeColor(change: number | null): string {
  if (change === null) return "text-blue-800";
  if (change > 0) return "text-green-700";
  if (change < 0) return "text-red-700";
  return "text-[#6b705c]";
}

function formatComparison(change: number | null): string {
  if (change === null) return "New";
  if (change > 0) return `↑ ${formatPercent(Math.abs(change))}`;
  if (change < 0) return `↓ ${formatPercent(Math.abs(change))}`;

  return "No change";
}

type View = { timeframe: Timeframe; market: MarketMode; topAllTime: boolean; start?: string; end?: string };

function viewHref(view: View, changes: Partial<View>): string {
  const next = { ...view, ...changes };
  const params = new URLSearchParams({ timeframe: next.timeframe, market: next.market });
  if (next.topAllTime) params.set("top", "all");
  if (next.timeframe === "custom") {
    if (next.start) params.set("start", next.start);
    if (next.end) params.set("end", next.end);
  }
  return `/revenue?${params.toString()}`;
}

// Gabrielle Tobeck (Ryan, 2026-10-24): her voided native invoice
// (duplicate of a Jobber invoice she paid directly -- see
// app/api/invoices/void-duplicate-invoice/route.ts) was still showing
// as outstanding on this page, and double-counting into her zip code's
// revenue alongside Shaina Bohns' job in the same zip. The outstanding
// list below reads invoice_financials/outstanding_invoices' own
// `status` column and just hadn't been taught to exclude "void" (only
// "paid"/"draft" -- dashboard/page.tsx's fetchOutstandingInvoices fixed
// this exact gap for Gabrielle on 2026-10-05, but this page has its own
// separate outstanding filter that never got the same fix). The
// market/service-category revenue totals below are a second, different
// gap: invoice_financials doesn't expose `status` in the columns this
// page was already selecting, so a voided invoice's total was never
// excluded there at all, in range or out. Rather than guess at
// invoice_financials' exact column list, this cross-checks the
// jobber_invoice_ids it already returns (confirmed present --
// fetchServiceCategoryRevenue below already selects it successfully)
// against jobber_invoices.status directly, same source of truth
// dashboard/page.tsx's fix already trusts.
async function fetchVoidJobberInvoiceIds(
  invoiceIds: string[],
): Promise<Set<string>> {
  const { rows, error } = await selectByIds<{ jobber_invoice_id: string; status: string | null }>(
    "jobber_invoices",
    "jobber_invoice_id, status",
    "jobber_invoice_id",
    invoiceIds,
  );
  if (error) throw new Error(error);

  return new Set(rows.filter((row) => row.status === "void").map((row) => row.jobber_invoice_id));
}

async function fetchMarketInvoices(
  startDate: string,
  endDate: string,
): Promise<MarketInvoice[]> {
  const pageSize = 1000;
  const rows: MarketInvoice[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("invoice_financials")
      .select(
        "jobber_invoice_id, jobber_client_id, issue_date, invoice_total, outstanding_balance",
      )
      .gte("issue_date", startDate)
      .lte("issue_date", endDate)
      .not("jobber_client_id", "is", null)
      .order("jobber_invoice_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as MarketInvoice[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  const voidIds = await fetchVoidJobberInvoiceIds(
    rows.map((row) => row.jobber_invoice_id),
  );

  return rows.filter((row) => !voidIds.has(row.jobber_invoice_id));
}



// Finished visits by the day they were scheduled, the same count as
// "Completed" on the Schedule. This tile used to count invoices, which ran
// low: a weekly customer is one invoice for four visits (Ryan, 2026-12-24).
async function countCompletedVisits(startDate: string, endDate: string): Promise<number> {
  const { count, error } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id", { count: "exact", head: true })
    .ilike("visit_status", "completed")
    .gte("start_at", `${startDate}T00:00:00-07:00`)
    .lte("start_at", `${endDate}T23:59:59-07:00`);

  if (error) throw error;
  return count ?? 0;
}

async function fetchServiceCategories(invoices: MarketInvoice[]): Promise<Map<string, string>> {
  const { rows, error } = await selectByIds<{ jobber_invoice_id: string; service_category: string | null }>(
    "invoice_service_category",
    "jobber_invoice_id, service_category",
    "jobber_invoice_id",
    invoices.map((invoice) => invoice.jobber_invoice_id),
  );
  if (error) throw new Error(error);

  return new Map(rows.flatMap((row) => (row.service_category ? [[row.jobber_invoice_id, row.service_category] as const] : [])));
}

async function fetchDashboardPayments(
  startDate: string,
  endDate: string,
): Promise<DashboardPayment[]> {
  const pageSize = 1000;
  const rows: DashboardPayment[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("jobber_payments")
      .select("amount, payment_date, tip_amount")
      // A payment Jobber has since marked refunded is not revenue. Refund rows
      // this app mirrors are negative and must stay so they subtract.
      .or("transaction_status.is.null,transaction_status.not.ilike.%refund%,amount.lt.0")
      .gte("payment_date", startDate)
      .lte("payment_date", endDate)
      .order("jobber_payment_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as DashboardPayment[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// Jobber's real per-transaction credit-card/ACH processing fee lives on
// individual payment records (jobber_payment_fees), NOT on the payout —
// see supabase/migrations/022_add_jobber_payment_fees.sql for the full
// story (jobber_payouts.fee_amount was confirmed to always be 0 on this
// account). Filtered by entry_date (when the payment itself happened),
// matching the same timeline as payment_date used for Tips/Average
// Payment above.
async function fetchDashboardPaymentFees(
  startDate: string,
  endDate: string,
): Promise<DashboardPaymentFee[]> {
  const pageSize = 1000;
  const rows: DashboardPaymentFee[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("jobber_payment_fees")
      .select("fee_amount, surcharge_amount, entry_date")
      .gte("entry_date", startDate)
      .lte("entry_date", endDate)
      .order("jobber_payment_record_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as DashboardPaymentFee[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// Tier 1 Stage 6 -- native counterpart to fetchDashboardPaymentFees,
// reading from payments.fee_amount (set by
// lib/stripeWebhookProcessor.ts's handlePaymentIntentSucceeded) instead
// of jobber_payment_fees. Filtered by paid_at, same role entry_date
// plays for the Jobber side -- when the payment itself cleared, not when
// the invoice was issued.
async function fetchNativeProcessingFees(
  startDate: string,
  endDate: string,
): Promise<NativeProcessingFee[]> {
  const pageSize = 1000;
  const rows: NativeProcessingFee[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("payments")
      .select("fee_amount")
      .eq("status", "succeeded")
      .gte("paid_at", `${startDate}T00:00:00-07:00`)
      .lte("paid_at", `${endDate}T23:59:59-07:00`)
      .order("id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as NativeProcessingFee[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// Everything logged as a real business expense in the period (bank feed,
// processing fees, manual entries) -- same rule as the Profit & Loss page:
// journal entries (owner draws, loan payments, transfers) are not
// expenses, so they are left out with ledger_type null.
async function fetchExpenseTotal(
  startDate: string,
  endDate: string,
): Promise<number> {
  const pageSize = 1000;
  let total = 0;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("expenses")
      .select("amount")
      .gte("expense_date", startDate)
      .lte("expense_date", endDate)
      .is("ledger_type", null)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as { amount: number | string }[];
    for (const row of batch) total += toNumber(row.amount);

    if (batch.length < pageSize) break;
  }

  return total;
}

async function fetchMarketCustomers(): Promise<MarketCustomer[]> {
  const pageSize = 1000;
  const rows: MarketCustomer[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("customers")
      .select("jobber_client_id, full_name, company_name, city, postal_code")
      .not("jobber_client_id", "is", null)
      .order("id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as MarketCustomer[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);

  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMonth(value: string): string {
  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
  }).format(date);
}

function statusClasses(daysPastDue: number): string {
  if (daysPastDue >= 60) {
    return "bg-red-100 text-red-800";
  }

  if (daysPastDue >= 30) {
    return "bg-orange-100 text-orange-800";
  }

  if (daysPastDue > 0) {
    return "bg-amber-100 text-amber-800";
  }

  return "bg-green-100 text-green-800";
}

export default async function RevenuePage({ searchParams }: RevenuePageProps) {
  const params = await searchParams;
  const timeframe: Timeframe = isTimeframe(params.timeframe)
    ? params.timeframe
    : "this-month";
  const marketMode: MarketMode = isMarketMode(params.market)
    ? params.market
    : "zip";
  const topAllTime = params.top === "all";
  const view: View = { timeframe, market: marketMode, topAllTime, start: params.start, end: params.end };

  const {
    startDate,
    endDate,
    label: marketDateLabel,
  } = getDateRange(timeframe, params.start, params.end);

  const {
    startDate: previousStartDate,
    endDate: previousEndDate,
    label: previousMarketDateLabel,
  } = getPreviousDateRange(timeframe, startDate, endDate);
  const today = phoenixToday();
  const compared = yearOverYearRange(today);
  const [
    topCustomersResult,
    outstanding,
    forecastResult,
    overheadCosts,
    marketInvoices,
    previousMarketInvoices,
    marketCustomers,
    dashboardPayments,
    dashboardPaymentFees,
    nativeProcessingFees,
    totalLoggedExpenses,
    visitsCompleted,
    comparedInvoices,
  ] = await Promise.all([
    supabaseServer
      .from("customer_financials")
      .select("jobber_client_id, customer_name, invoice_count, lifetime_invoiced")
      .order("lifetime_invoiced", { ascending: false })
      .limit(TOP),

    fetchOutstandingInvoices(),

    supabaseServer
      .from("forecast_next_12_months_final")
      .select(
        "month, recurring_revenue_projected, seasonal_one_off_estimate, projected_total_revenue",
      )
      .order("month", { ascending: true }),

    fetchOverheadCosts(),

    fetchMarketInvoices(startDate, endDate),
    fetchMarketInvoices(previousStartDate, previousEndDate),
    fetchMarketCustomers(),
    fetchDashboardPayments(startDate, endDate),
    fetchDashboardPaymentFees(startDate, endDate),
    fetchNativeProcessingFees(startDate, endDate),
    fetchExpenseTotal(startDate, endDate),
    countCompletedVisits(startDate, endDate),
    fetchMarketInvoices(compared.start, compared.end),
  ]);

  const queryErrors = [
    topCustomersResult.error,
    forecastResult.error,
  ].filter(Boolean);

  if (queryErrors.length > 0) {
    throw new Error(
      queryErrors
        .map((error) => error?.message)
        .filter(Boolean)
        .join(", "),
    );
  }

  const forecastMonths = (forecastResult.data ?? []) as ForecastMonth[];

  const totalOverheadForRange = calculateOverheadForRange(
    overheadCosts,
    startDate,
    endDate,
  );


  const maxForecastValue = Math.max(
    1,
    ...forecastMonths.map((m) => toNumber(m.projected_total_revenue)),
  );

  const totalForecastRevenue = forecastMonths.reduce(
    (sum, m) => sum + toNumber(m.projected_total_revenue),
    0,
  );

  const totalForecastRecurring = forecastMonths.reduce(
    (sum, m) => sum + toNumber(m.recurring_revenue_projected),
    0,
  );

  const dashboardRevenue = marketInvoices.reduce(
    (sum, invoice) => sum + toNumber(invoice.invoice_total),
    0,
  );

  // Same math as the Profit & Loss page: revenue (invoices issued) minus
  // fixed overhead minus everything logged as an expense. Expenses are
  // dated by when they hit the bank and revenue by invoice date, so a
  // short period (a week) can swing; a month or more is the real picture.
  const totalCostsForRange = totalOverheadForRange + totalLoggedExpenses;
  const netProfit = dashboardRevenue - totalCostsForRange;
  const profitMargin = dashboardRevenue > 0 ? netProfit / dashboardRevenue : null;

  const dashboardOutstandingInvoices = marketInvoices.filter(
    (invoice) => toNumber(invoice.outstanding_balance) > 0,
  );

  const dashboardOutstandingBalance = dashboardOutstandingInvoices.reduce(
    (sum, invoice) => sum + toNumber(invoice.outstanding_balance),
    0,
  );

  const totalPayments = dashboardPayments.reduce(
    (sum, payment) => sum + toNumber(payment.amount),
    0,
  );

  const averagePayment =
    dashboardPayments.length > 0
      ? totalPayments / dashboardPayments.length
      : 0;

  const totalTips = dashboardPayments.reduce(
    (sum, payment) => sum + toNumber(payment.tip_amount),
    0,
  );

  // Combines both sources -- jobber_payment_fees (existing Jobber-billed
  // invoices) and payments.fee_amount (Tier 1 Stage 6, anything charged
  // natively through Stripe, currently just /invoice-test traffic ahead
  // of Stage 7's real cutover). The two won't double-count: a given
  // charge only ever lands in one source depending on which system
  // actually processed the card.
  const totalProcessingFees =
    dashboardPaymentFees.reduce(
      (sum, fee) =>
        sum + toNumber(fee.fee_amount) + toNumber(fee.surcharge_amount),
      0,
    ) +
    nativeProcessingFees.reduce(
      (sum, fee) => sum + toNumber(fee.fee_amount),
      0,
    );

  const totalChargedPayments =
    dashboardPaymentFees.length + nativeProcessingFees.length;

  const [serviceByInvoice, previousServiceByInvoice] = await Promise.all([
    fetchServiceCategories(marketInvoices),
    fetchServiceCategories(previousMarketInvoices),
  ]);

  const customerById = new Map(marketCustomers.map((customer) => [customer.jobber_client_id, customer]));
  const placeOf = (clientId: string) => {
    const customer = customerById.get(clientId);
    return marketMode === "city" ? cityName(customer?.city ?? null) : zipCode(customer?.postal_code ?? null);
  };
  const invoiceRows = (invoices: MarketInvoice[], group: (invoice: MarketInvoice, clientId: string) => string | null): InvoiceRow[] =>
    invoices.flatMap((invoice) => {
      const id = invoice.jobber_client_id;
      if (!id) return [];
      const customer = customerById.get(id);
      return [
        {
          customer: { id, name: customer?.full_name || customer?.company_name || "Unnamed Customer" },
          total: toNumber(invoice.invoice_total),
          group: group(invoice, id),
        },
      ];
    });

  const placeRows = invoiceRows(marketInvoices, (_, id) => placeOf(id));
  const places = summarizeGroups(placeRows).slice(0, TOP);
  const previousPlaces = summarizeGroups(invoiceRows(previousMarketInvoices, (_, id) => placeOf(id)));
  const services = summarizeGroups(
    invoiceRows(marketInvoices, (invoice) => serviceByInvoice.get(invoice.jobber_invoice_id) ?? "Uncategorized"),
  );
  const previousServices = summarizeGroups(
    invoiceRows(previousMarketInvoices, (invoice) => previousServiceByInvoice.get(invoice.jobber_invoice_id) ?? "Uncategorized"),
  );

  const topCustomers: GroupCustomer[] = topAllTime
    ? ((topCustomersResult.data ?? []) as CustomerFinancial[]).map((row) => ({
        id: row.jobber_client_id,
        name: row.customer_name || "Unnamed Customer",
        invoices: toNumber(row.invoice_count),
        revenue: toNumber(row.lifetime_invoiced),
      }))
    : summarizeCustomers(placeRows).slice(0, TOP);

  const largestOutstanding = outstanding.slice(0, TOP).map((invoice) => ({
    ...invoice,
    daysPastDue: invoice.due_date ? Math.round((Date.parse(today) - Date.parse(invoice.due_date.slice(0, 10))) / 86_400_000) : 0,
  }));

  const timeframeOptions: Array<{ value: Timeframe; label: string }> = [
    { value: "last-7-days", label: "Last 7 Days" },
    { value: "last-month", label: "Last Month" },
    { value: "this-month", label: "This Month" },
    { value: "last-90-days", label: "Last 90 Days" },
    { value: "ytd", label: "YTD" },
    { value: "custom", label: "Custom" },
  ];

  const primaryCards = [
    {
      title: "Revenue",
      value: formatCurrency(dashboardRevenue),
      subtitle: "Invoices issued",
      icon: "trending-up" as IconName,
    },
    {
      title: "Outstanding Invoices",
      value: formatCurrency(dashboardOutstandingBalance),
      subtitle: `${formatNumber(
        dashboardOutstandingInvoices.length,
      )} invoices with balances`,
      icon: "file-clock" as IconName,
    },
    {
      title: "Visits Completed",
      value: formatNumber(visitsCompleted),
      subtitle: "Finished visits on the schedule",
      icon: "circle-check" as IconName,
    },
    {
      title: "Average Payment",
      value: formatCurrency(averagePayment),
      subtitle: `${formatNumber(dashboardPayments.length)} payments received`,
      icon: "banknote" as IconName,
    },
    {
      title: "Tips Collected",
      value: formatCurrency(totalTips),
      subtitle: "Payments received",
      icon: "hand-coins" as IconName,
    },
    {
      title: "Processing Fees",
      value: formatCurrency(totalProcessingFees),
      subtitle: `Credit card / ACH fees · ${formatNumber(totalChargedPayments)} charged payments`,
      icon: "landmark" as IconName,
    },
    {
      title: "Net Profit",
      value: formatCurrency(netProfit),
      subtitle: `Revenue minus ${formatCurrency(totalCostsForRange)} in expenses`,
      icon: "circle-dollar-sign" as IconName,
    },
    {
      title: "Profit Margin",
      value: profitMargin !== null ? formatPercent(profitMargin) : "N/A",
      subtitle:
        profitMargin !== null
          ? "Net profit as a share of revenue"
          : "No revenue in this period yet",
      icon: "percent" as IconName,
    },
  ];

  const yearPairs = yearOverYear(comparedInvoices.map((invoice) => ({ date: invoice.issue_date, total: toNumber(invoice.invoice_total) })), today);
  const maxPair = Math.max(1, ...yearPairs.flatMap((pair) => [pair.thisYear, pair.lastYear]));
  const last12 = yearPairs.reduce((sum, pair) => sum + pair.thisYear, 0);
  const before12 = yearPairs.reduce((sum, pair) => sum + pair.lastYear, 0);

  const periodName = timeframeOptions.find((option) => option.value === timeframe)?.label.replace(/^Last (?=\d)/, "") ?? "";
  const placeTotal = placeRows.reduce((sum, row) => sum + (row.group ? row.total : 0), 0);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Financial</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Revenue</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/revenue/recurring" className="rounded-xl border border-[#174734] px-3 py-1.5 text-sm font-bold transition hover:bg-white">
              Recurring Revenue
            </Link>
            <p className="mx-2 text-sm font-semibold text-[#6b705c]">{marketDateLabel}</p>
            {timeframeOptions.map((option) => (
              <Link
                key={option.value}
                href={viewHref(view, { timeframe: option.value })}
                scroll={false}
                className={`rounded-xl border px-3 py-1.5 text-sm font-bold transition ${
                  timeframe === option.value
                    ? "border-[#d4af37] bg-[#d4af37] text-[#174734]"
                    : "border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </header>

        {timeframe === "custom" && (
          <form method="GET" action="/revenue" className="mt-4 flex flex-wrap items-end gap-3 xl:justify-end">
            <input type="hidden" name="timeframe" value="custom" />
            <input type="hidden" name="market" value={marketMode} />
            {topAllTime && <input type="hidden" name="top" value="all" />}

            {[
              { label: "Start date", name: "start", value: startDate },
              { label: "End date", name: "end", value: endDate },
            ].map((field) => (
              <label key={field.name} className="text-sm font-semibold text-[#6b705c]">
                {field.label}
                <input
                  type="date"
                  name={field.name}
                  defaultValue={field.value}
                  className="mt-1 block rounded-xl border border-[#d8d3c6] bg-white px-3 py-2 text-[#174734]"
                />
              </label>
            ))}

            <button type="submit" className="rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white">
              Apply Dates
            </button>
          </form>
        )}

        <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {primaryCards.map((card) => (
            <StatTile key={card.title} center label={card.title} value={card.value} hint={card.subtitle} icon={card.icon} />
          ))}
        </section>

        <section className="mt-4 grid gap-4 xl:grid-cols-3">
          <Panel
            title="Top Customers"
            actions={
              <SectionTabs
                options={[
                  { label: periodName, href: viewHref(view, { topAllTime: false }), on: !topAllTime },
                  { label: "All Time", href: viewHref(view, { topAllTime: true }), on: topAllTime },
                ]}
              />
            }
          >
            {topCustomers.map((customer, index) => (
              <Link key={customer.id} href={`/customers/${encodeURIComponent(customer.id)}`} className={`block ${CARD}`}>
                <CardRow
                  rank={index + 1}
                  title={customer.name}
                  sub={invoicesAndTicket(customer.invoices, customer.revenue)}
                  value={formatCurrency(customer.revenue)}
                />
              </Link>
            ))}
            {topCustomers.length === 0 && <NothingYet />}
          </Panel>

          <Panel
            title={marketMode === "city" ? "Top Cities" : "Top Zip Codes"}
            actions={
              <SectionTabs
                options={[
                  { label: "Zip Codes", href: viewHref(view, { market: "zip" }), on: marketMode === "zip" },
                  { label: "Cities", href: viewHref(view, { market: "city" }), on: marketMode === "city" },
                ]}
              />
            }
          >
            {places.map((place, index) => (
              <GroupCard
                key={place.name}
                rank={index + 1}
                group={place}
                total={placeTotal}
                previous={previousPlaces.find((other) => other.name === place.name)}
                previousLabel={previousMarketDateLabel}
              />
            ))}
            {places.length === 0 && <NothingYet />}
          </Panel>

          <Panel title="Revenue by Service">
            {services.map((service, index) => (
              <GroupCard
                key={service.name}
                rank={index + 1}
                group={service}
                total={dashboardRevenue}
                previous={previousServices.find((other) => other.name === service.name)}
                previousLabel={previousMarketDateLabel}
              />
            ))}
            {services.length === 0 && <NothingYet />}
          </Panel>
        </section>

        <section className="mt-4 grid gap-4 xl:grid-cols-3">
          <Panel title="Each Month vs. Year Before">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: yearPairs.length === 12 ? "Last 12" : `Last ${yearPairs.length}`, value: formatCurrency(last12), dot: "bg-[#174734]" },
                { label: "Year before", value: formatCurrency(before12), dot: "bg-[#a9bba8]" },
                { label: "Change", value: formatComparison(calculatePercentChange(last12, before12)), dot: null },
              ].map((figure) => (
                <div key={figure.label} className="rounded-xl bg-[#f7f6f1] px-2 py-2">
                  <p className="flex items-center justify-center gap-1.5 text-xs text-[#6b705c]">
                    {figure.dot && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${figure.dot}`} />}
                    {figure.label}
                  </p>
                  <p className="mt-0.5 font-bold">{figure.value}</p>
                </div>
              ))}
            </div>
            {yearPairs.length === 0 && <NothingYet />}
            <div className="space-y-2.5 pt-2">
              {yearPairs.map((pair) => {
                const change = calculatePercentChange(pair.thisYear, pair.lastYear);
                return (
                  <div
                    key={pair.month}
                    className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm"
                    title={`${formatMonth(`${pair.month}-01`)}: ${formatCurrency(pair.thisYear)}, ${formatCurrency(pair.lastYear)} the year before`}
                  >
                    <p className="font-bold">{formatMonth(`${pair.month}-01`)}</p>
                    <div className="space-y-0.5">
                      <div className="h-2 rounded-r bg-[#174734]" style={{ width: `${(pair.thisYear / maxPair) * 100}%` }} />
                      <div className="h-2 rounded-r bg-[#a9bba8]" style={{ width: `${(pair.lastYear / maxPair) * 100}%` }} />
                    </div>
                    <p className="flex items-baseline text-right tabular-nums">
                      <b className="w-16">{formatCurrency(pair.thisYear)}</b>
                      <span className={`w-16 text-xs font-semibold ${changeColor(change)}`}>{formatComparison(change)}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </Panel>

          <article className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 truncate text-lg font-bold">Next 12 Months</h2>
              <Link
                href="/jobs?timeframe=next-month"
                className="-my-1 shrink-0 rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white"
              >
                Recurring Schedule
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                { label: "Total", value: totalForecastRevenue, dot: null },
                { label: "Recurring", value: totalForecastRecurring, dot: "bg-[#174734]" },
                { label: "One-off", value: totalForecastRevenue - totalForecastRecurring, dot: "bg-[#d4af37]" },
              ].map((figure) => (
                <div key={figure.label} className="rounded-xl bg-[#f7f6f1] px-2 py-2">
                  <p className="flex items-center justify-center gap-1.5 text-xs text-[#6b705c]">
                    {figure.dot && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${figure.dot}`} />}
                    {figure.label}
                  </p>
                  <p className="mt-0.5 font-bold sm:text-lg">{formatCurrency(figure.value)}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              {forecastMonths.length === 0 ? (
                <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No forecast yet.</p>
              ) : (
                forecastMonths.map((month) => {
                  const recurring = toNumber(month.recurring_revenue_projected);
                  const oneOff = toNumber(month.seasonal_one_off_estimate);

                  return (
                    <div key={month.month} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm">
                      <p className="font-bold">{formatMonth(month.month)}</p>
                      <div className="flex h-4 overflow-hidden rounded-full bg-[#eeeae0]">
                        <div className="h-full bg-[#174734]" style={{ width: `${(recurring / maxForecastValue) * 100}%` }} />
                        <div className="h-full bg-[#d4af37]" style={{ width: `${(oneOff / maxForecastValue) * 100}%` }} />
                      </div>
                      <p className="flex items-baseline text-right tabular-nums">
                        <b className="w-16">{formatCurrency(recurring + oneOff)}</b>
                        <span className="hidden w-32 text-xs text-[#6b705c] sm:inline xl:hidden">{formatCurrency(recurring)} recurring</span>
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </article>

          <Panel title="Largest Outstanding Invoices">
            {largestOutstanding.map((invoice) => (
              <Link
                key={invoice.jobber_invoice_id}
                href={invoice.jobber_client_id ? `/customers/${encodeURIComponent(invoice.jobber_client_id)}` : "/invoices"}
                className={`block ${CARD}`}
              >
                <CardRow
                  title={invoice.customer_name || "Unnamed Customer"}
                  sub={`${invoice.invoice_number ? `${invoice.invoice_number} · ` : ""}due ${formatDate(invoice.due_date).replace(/, \d{4}$/, "")}`}
                  value={formatCurrency(toNumber(invoice.outstanding_balance))}
                  note={
                    <span className={`rounded-full px-2 py-0.5 font-bold ${statusClasses(invoice.daysPastDue)}`}>
                      {invoice.daysPastDue > 0
                        ? `${formatNumber(invoice.daysPastDue)} ${invoice.daysPastDue === 1 ? "day" : "days"} late`
                        : "Not due yet"}
                    </span>
                  }
                />
              </Link>
            ))}
            {largestOutstanding.length === 0 && (
              <p className="rounded-xl bg-green-50 px-3 py-4 text-sm text-green-800">Nothing outstanding.</p>
            )}
          </Panel>
        </section>
      </div>
    </main>
  );
}

function NothingYet() {
  return <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No invoices in this timeframe.</p>;
}

// Three columns on a laptop leave no room for the word "ticket".
function invoicesAndTicket(invoices: number, revenue: number): ReactNode {
  return (
    <>
      {formatNumber(invoices)} {invoices === 1 ? "invoice" : "invoices"} · {formatCurrency(revenue / Math.max(invoices, 1))} avg
      <span className="xl:max-[96rem]:hidden"> ticket</span>
    </>
  );
}

// A ZIP, city or service. Opens to its customers.
function GroupCard({
  rank,
  group,
  total,
  previous,
  previousLabel,
}: {
  rank: number;
  group: GroupSummary;
  total: number;
  previous: GroupSummary | undefined;
  previousLabel: string;
}) {
  const change = calculatePercentChange(group.revenue, previous?.revenue ?? 0);

  return (
    <OpenCard
      rank={rank}
      title={group.name}
      sub={invoicesAndTicket(group.invoices, group.revenue)}
      value={formatCurrency(group.revenue)}
      note={<span className={`font-semibold ${changeColor(change)}`}>{formatComparison(change)}</span>}
    >
      <p className="py-1 text-xs text-[#6b705c]">
        {total > 0 && `${formatPercent(group.revenue / total)} of revenue · `}
        {formatCurrency(previous?.revenue ?? 0)} in {previousLabel}
      </p>
      <div className="max-h-72 overflow-y-auto">
        {group.customers.map((customer) => (
          <Link
            key={customer.id}
            href={`/customers/${encodeURIComponent(customer.id)}`}
            className="flex items-center justify-between gap-3 py-1 hover:underline"
          >
            <span className="min-w-0 truncate font-semibold">{customer.name}</span>
            <span className="shrink-0 text-[#6b705c]">
              {customer.invoices > 1 && `${formatNumber(customer.invoices)} invoices · `}
              {formatCurrency(customer.revenue)}
            </span>
          </Link>
        ))}
      </div>
    </OpenCard>
  );
}
