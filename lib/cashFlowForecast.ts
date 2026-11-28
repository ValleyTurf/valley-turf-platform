// Gathers the real numbers for the cash flow forecast (bank balances,
// unpaid invoices, the monthly revenue projection, recent spending) and
// hands them to the pure math in lib/cashFlowForecastLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { toNumber } from "@/lib/format";
import { getTrackedAccountsWithBalances } from "@/lib/bankReconciliation";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  addDays,
  averageWeeklyOutflow,
  buildCashFlowForecast,
  type ForecastMonthInput,
  type ForecastResult,
  type OpenInvoice,
} from "@/lib/cashFlowForecastLogic";

const OUTFLOW_WINDOW_DAYS = 91;
const NOT_OWED_STATUSES = new Set(["paid", "draft", "void"]);
const NON_CASH_SUBTYPES = ["credit", "loan", "mortgage", "line of credit"];

export type CashFlowForecastData = {
  today: string;
  forecast: ForecastResult;
  startingCash: number | null;
  cashAccountCount: number;
  balanceAsOf: string | null;
  openInvoiceCount: number;
  openInvoiceTotal: number;
  weeklyOutflow: number;
  hasProjection: boolean;
};

async function loadStartingCash(): Promise<{ cash: number | null; accounts: number; asOf: string | null }> {
  const accounts = await getTrackedAccountsWithBalances();
  if (accounts.length === 0) return { cash: null, accounts: 0, asOf: null };

  // Plaid's subtype says what kind of account it is. Credit cards report
  // the amount OWED as their balance, so they must never be added to cash.
  const { data: subtypeRows } = await supabaseServer
    .from("bank_accounts")
    .select("id, subtype")
    .in("id", accounts.map((a) => a.id));

  const subtypeById = new Map(
    (subtypeRows ?? []).map((r) => [r.id as string, String(r.subtype ?? "").toLowerCase()])
  );

  const usable = accounts.filter((a) => {
    if (a.isLoan || a.liveBalance === null) return false;
    const subtype = subtypeById.get(a.id) ?? "";
    return !NON_CASH_SUBTYPES.some((word) => subtype.includes(word));
  });

  if (usable.length === 0) return { cash: null, accounts: 0, asOf: null };

  const asOfDates = usable.map((a) => a.liveBalanceAsOf).filter((d): d is string => !!d).sort();

  return {
    cash: usable.reduce((sum, a) => sum + (a.liveBalance ?? 0), 0),
    accounts: usable.length,
    asOf: asOfDates[0] ?? null,
  };
}

async function loadOpenInvoices(): Promise<OpenInvoice[]> {
  const { data, error } = await supabaseServer
    .from("outstanding_invoices")
    .select("jobber_invoice_id, status, issue_date, due_date, outstanding_balance");

  if (error) throw new Error(`Could not load unpaid invoices: ${error.message}`);

  const rows = (data ?? []) as Array<{
    jobber_invoice_id: string;
    status: string | null;
    issue_date: string | null;
    due_date: string | null;
    outstanding_balance: number | string;
  }>;

  // The view's own balance ignores invoice status, so cross-check against
  // jobber_invoices the same way the dashboard does.
  const hidden = new Set<string>();
  const ids = rows.map((r) => r.jobber_invoice_id);

  for (let i = 0; i < ids.length; i += 200) {
    const { data: statusRows } = await supabaseServer
      .from("jobber_invoices")
      .select("jobber_invoice_id, status")
      .in("jobber_invoice_id", ids.slice(i, i + 200));

    for (const row of statusRows ?? []) {
      if (NOT_OWED_STATUSES.has(String(row.status ?? "").toLowerCase())) {
        hidden.add(row.jobber_invoice_id as string);
      }
    }
  }

  const invoices: OpenInvoice[] = rows
    .filter((r) => !NOT_OWED_STATUSES.has(String(r.status ?? "").toLowerCase()) && !hidden.has(r.jobber_invoice_id))
    .map((r) => ({
      amount: toNumber(r.outstanding_balance),
      dueDate: r.due_date,
      issueDate: r.issue_date,
    }));

  // Invoices created in the CRM itself (not Jobber) that are sent and unpaid.
  const { data: nativeRows } = await supabaseServer
    .from("invoices")
    .select("total, issue_date, due_date, status")
    .in("status", ["sent", "overdue"]);

  for (const r of nativeRows ?? []) {
    invoices.push({
      amount: toNumber(r.total as number | string),
      dueDate: (r.due_date as string | null) ?? null,
      issueDate: (r.issue_date as string | null) ?? null,
    });
  }

  return invoices;
}

async function loadMonths(): Promise<ForecastMonthInput[]> {
  const { data } = await supabaseServer
    .from("forecast_next_12_months_final")
    .select("month, recurring_revenue_projected, seasonal_one_off_estimate")
    .order("month", { ascending: true });

  return (data ?? []).map((r) => ({
    month: String(r.month),
    recurring: toNumber(r.recurring_revenue_projected as number | string),
    oneOff: toNumber(r.seasonal_one_off_estimate as number | string),
  }));
}

async function loadRecentAmounts(today: string): Promise<number[]> {
  const from = addDays(today, -OUTFLOW_WINDOW_DAYS);
  const amounts: number[] = [];

  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabaseServer
      .from("expenses")
      .select("amount")
      .gte("expense_date", from)
      .lt("expense_date", today)
      .range(start, start + 999);

    if (error) throw new Error(`Could not load recent spending: ${error.message}`);

    for (const row of data ?? []) amounts.push(toNumber(row.amount as number | string));

    if ((data ?? []).length < 1000) break;
  }

  return amounts;
}

export async function loadCashFlowForecast(): Promise<CashFlowForecastData> {
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);

  const [cash, openInvoices, months, amounts] = await Promise.all([
    loadStartingCash(),
    loadOpenInvoices(),
    loadMonths(),
    loadRecentAmounts(today),
  ]);

  const weeklyOutflow = averageWeeklyOutflow(amounts, OUTFLOW_WINDOW_DAYS);

  return {
    today,
    forecast: buildCashFlowForecast({
      today,
      startingCash: cash.cash,
      openInvoices,
      months,
      weeklyOutflow,
    }),
    startingCash: cash.cash,
    cashAccountCount: cash.accounts,
    balanceAsOf: cash.asOf,
    openInvoiceCount: openInvoices.length,
    openInvoiceTotal: openInvoices.reduce((sum, i) => sum + i.amount, 0),
    weeklyOutflow,
    hasProjection: months.length > 0,
  };
}
