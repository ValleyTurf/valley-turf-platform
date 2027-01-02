// Gathers the real numbers for the cash flow forecast (bank balances,
// unpaid invoices, the schedule, recent spending) and
// hands them to the pure math in lib/cashFlowForecastLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { toNumber } from "@/lib/format";
import { getTrackedAccountsWithBalances } from "@/lib/bankReconciliation";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { loadRevenueForecast } from "@/lib/revenueForecast";
import { withoutInvoiced } from "@/lib/revenueForecastLogic";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  addDays,
  averageWeeklyCosts,
  buildCashFlowForecast,
  type ForecastResult,
  REGULAR_LOAN_PAYMENT,
  type OpenInvoice,
  type SpendingRow,
} from "@/lib/cashFlowForecastLogic";

const OUTFLOW_WINDOW_DAYS = 91;
const NON_CASH_SUBTYPES = ["credit", "loan", "mortgage", "line of credit"];

export type CashFlowForecastData = {
  today: string;
  forecast: ForecastResult;
  startingCash: number | null;
  cashAccountCount: number;
  balanceAsOf: string | null;
  openInvoiceCount: number;
  openInvoiceTotal: number;
  weeklyCosts: number;
};

async function loadStartingCash(): Promise<{ cash: number | null; accounts: number; asOf: string | null }> {
  const accounts = await getTrackedAccountsWithBalances();
  if (accounts.length === 0) return { cash: null, accounts: 0, asOf: null };

  // Plaid's subtype says what kind of account it is. Credit cards report
  // the amount OWED as their balance, so they must never be added to cash.
  const usable = accounts.filter((a) => {
    if (a.isLoan || a.liveBalance === null) return false;
    const subtype = (a.subtype ?? "").toLowerCase();
    return !NON_CASH_SUBTYPES.some((word) => subtype.includes(word));
  });

  if (usable.length === 0) return { cash: null, accounts: 0, asOf: null };

  const asOfDates = usable
    .map((a) => a.liveBalanceAsOf)
    .filter((d): d is string => !!d)
    .sort();

  return {
    cash: usable.reduce((sum, a) => sum + (a.liveBalance ?? 0), 0),
    accounts: usable.length,
    asOf: asOfDates[0] ?? null,
  };
}

async function loadOpenInvoices(): Promise<OpenInvoice[]> {
  return (await fetchOutstandingInvoices()).map((r) => ({
    amount: toNumber(r.outstanding_balance),
    dueDate: r.due_date,
    issueDate: r.issue_date,
  }));
}

async function loadRecentSpending(today: string): Promise<SpendingRow[]> {
  const { data, error } = await fetchAllRows<{ amount: number | string; ledger_type: string | null; loan_interest_for_expense_id: string | null }>(
    (from, to) =>
      supabaseServer
        .from("expenses")
        .select("amount, ledger_type, loan_interest_for_expense_id")
        .gte("expense_date", addDays(today, -OUTFLOW_WINDOW_DAYS))
        .lt("expense_date", today)
        .order("id")
        .range(from, to),
  );
  if (error) throw new Error(`Could not load recent spending: ${error.message}`);

  return data.map((row) => ({
    amount: toNumber(row.amount),
    ledgerType: row.ledger_type,
    isLoanInterest: row.loan_interest_for_expense_id !== null,
  }));
}

// Invoices already sent this month.
async function loadInvoicedThisMonth(month: string): Promise<{ clientId: string | null; total: number }[]> {
  const { data, error } = await fetchAllRows<{ jobber_client_id: string | null; total: number | string; status: string | null }>((from, to) =>
    supabaseServer
      .from("jobber_invoices")
      .select("jobber_client_id, total, status")
      .gte("issue_date", `${month}-01`)
      .order("jobber_invoice_id")
      .range(from, to),
  );
  if (error) throw new Error(`Could not load this month's invoices: ${error.message}`);
  return data.filter((row) => !/void|draft/i.test(row.status ?? "")).map((row) => ({ clientId: row.jobber_client_id, total: toNumber(row.total) }));
}

export async function loadCashFlowForecast(): Promise<CashFlowForecastData> {
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);

  const [cash, openInvoices, { months, recurringDays }, spending, invoiced] = await Promise.all([
    loadStartingCash(),
    loadOpenInvoices(),
    loadRevenueForecast(),
    loadRecentSpending(today),
    loadInvoicedThisMonth(today.slice(0, 7)),
  ]);

  const weeklyCosts = averageWeeklyCosts(spending, OUTFLOW_WINDOW_DAYS);

  return {
    today,
    forecast: buildCashFlowForecast({
      today,
      startingCash: cash.cash,
      openInvoices,
      months,
      recurringDays: withoutInvoiced(recurringDays, today.slice(0, 7), invoiced),
      weeklyCosts,
      weeklyLoan: (REGULAR_LOAN_PAYMENT * 12) / 52,
    }),
    startingCash: cash.cash,
    cashAccountCount: cash.accounts,
    balanceAsOf: cash.asOf,
    openInvoiceCount: openInvoices.length,
    openInvoiceTotal: openInvoices.reduce((sum, i) => sum + i.amount, 0),
    weeklyCosts,
  };
}
