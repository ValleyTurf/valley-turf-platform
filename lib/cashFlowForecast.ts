// Gathers the real numbers for the cash flow forecast (bank balances,
// unpaid invoices, the schedule, recent spending) and
// hands them to the pure math in lib/cashFlowForecastLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { toNumber } from "@/lib/format";
import { getTrackedAccountsWithBalances } from "@/lib/bankReconciliation";
import { loadRevenueForecast } from "@/lib/revenueForecast";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  addDays,
  averageWeeklyOutflow,
  buildCashFlowForecast,
  type ForecastResult,
  type OpenInvoice,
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
  weeklyOutflow: number;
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
  return (await fetchOutstandingInvoices()).map((r) => ({
    amount: toNumber(r.outstanding_balance),
    dueDate: r.due_date,
    issueDate: r.issue_date,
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
      .order("id")
      .range(start, start + 999);

    if (error) throw new Error(`Could not load recent spending: ${error.message}`);

    for (const row of data ?? []) amounts.push(toNumber(row.amount as number | string));

    if ((data ?? []).length < 1000) break;
  }

  return amounts;
}

export async function loadCashFlowForecast(): Promise<CashFlowForecastData> {
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);

  const [cash, openInvoices, { months, recurringDays }, amounts] = await Promise.all([
    loadStartingCash(),
    loadOpenInvoices(),
    loadRevenueForecast(),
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
      recurringDays,
      weeklyOutflow,
    }),
    startingCash: cash.cash,
    cashAccountCount: cash.accounts,
    balanceAsOf: cash.asOf,
    openInvoiceCount: openInvoices.length,
    openInvoiceTotal: openInvoices.reduce((sum, i) => sum + i.amount, 0),
    weeklyOutflow,
  };
}
