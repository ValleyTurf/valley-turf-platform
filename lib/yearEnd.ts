// Year-End Books (Ryan, 2026-12-24): what the business owns, what it owes
// and what's left for the owners, on any day. Reads the same balances,
// invoices and expenses the other money pages use. Math is in
// lib/yearEndLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toNumber } from "@/lib/format";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { getStripeClient } from "@/lib/stripe";
import { loanRowEffect } from "@/lib/loanPayments";
import { getTrackedAccountsWithBalances, type TrackedAccountBalance } from "@/lib/bankReconciliation";
import { loadYear } from "@/lib/taxPackage";
import {
  addDays,
  bookValue,
  customerBalances,
  depreciationInYear,
  explainEquity,
  ownerTotals,
  round2,
  saleGain,
  sheetTotals,
  tipsCollected,
  transfersWithNoMatch,
  type Equipment,
  type EquityStep,
  type OwnerRow,
  type OwnerTotal,
  type SheetGroup,
  type SheetInvoice,
  type SheetLine,
  type SheetPayment,
  type TransferRow,
} from "@/lib/yearEndLogic";

// The CRM has no bank balances from before this year, so its first
// January 1 is typed in from QuickBooks.
export const FIRST_BOOKS_YEAR = 2026;

export type EquipmentRow = Equipment & {
  id: string;
  name: string;
  inExpenses: boolean;
  notes: string | null;
};

export type SheetItem = { id: string; side: "asset" | "liability"; name: string; amount: number };

export type SavedSheet = {
  asOf: string;
  source: "entered" | "saved";
  lines: SheetLine[];
  equity: number;
  savedByName: string | null;
  savedAt: string;
};

export type OwnerEntry = {
  id: string;
  date: string;
  text: string;
  amount: number;
  type: "owner_draw" | "owner_contribution";
  ownerId: string | null;
};

export type BookAccount = TrackedAccountBalance & { onSheet: boolean };

export type YearEndBooks = {
  year: number;
  asOf: string;
  yearOver: boolean;
  lines: SheetLine[];
  totals: { assets: number; liabilities: number; equity: number };
  opening: SavedSheet | null;
  saved: SavedSheet | null;
  walk: { steps: EquityStep[]; expected: number; unexplained: number } | null;
  owners: OwnerTotal[];
  unassignedDraws: number;
  unassignedContributions: number;
  ownerEntries: OwnerEntry[];
  equipment: EquipmentRow[];
  equipmentIdeas: { id: string; date: string; text: string; amount: number }[];
  items: SheetItem[];
  accounts: BookAccount[];
  accountsWithNoBalance: string[];
  // Accounts whose balance here doesn't match the bank right now.
  offFromBank: { id: string; name: string; by: number }[];
  loneTransfers: TransferRow[];
  unreviewedBankRows: number;
  stripeError: string | null;
};

export function phoenixToday(): string {
  return toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
}

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`Couldn't read ${what}: ${error.message}`);
}

const MISSING = /does not exist|could not find|schema cache/i;

export async function yearEndReady(): Promise<boolean> {
  const { error } = await supabaseServer.from("balance_sheet_items").select("id").limit(1);
  if (!error) return true;
  if (MISSING.test(error.message)) return false;
  throw new Error(`Couldn't read the year-end books: ${error.message}`);
}

export async function loadOwners(): Promise<OwnerRow[]> {
  const { data, error } = await supabaseServer
    .from("business_owners")
    .select("id, name, share")
    .order("sort_order", { ascending: true });
  fail("the owners", error);
  return (data ?? []).map((o) => ({ id: o.id as string, name: o.name as string, share: toNumber(o.share) }));
}

async function loadEquipment(): Promise<(EquipmentRow & { expenseId: string | null })[]> {
  const { data, error } = await supabaseServer
    .from("equipment_assets")
    .select("id, name, purchased_on, cost, life_years, expense_id, in_expenses, sold_on, sold_for, notes")
    .order("purchased_on", { ascending: false });
  fail("the equipment list", error);
  return (data ?? []).map((e) => ({
    id: e.id as string,
    name: e.name as string,
    purchasedOn: e.purchased_on as string,
    cost: toNumber(e.cost),
    lifeYears: Number(e.life_years),
    soldOn: e.sold_on as string | null,
    soldFor: e.sold_for === null ? null : toNumber(e.sold_for),
    inExpenses: Boolean(e.in_expenses),
    notes: e.notes as string | null,
    expenseId: e.expense_id as string | null,
  }));
}

export async function loadSavedSheet(asOf: string): Promise<SavedSheet | null> {
  const { data, error } = await supabaseServer
    .from("balance_sheets")
    .select("as_of, source, lines, equity, saved_by_name, saved_at")
    .eq("as_of", asOf)
    .maybeSingle();
  fail("the saved balance sheet", error);
  if (!data) return null;
  return {
    asOf: data.as_of as string,
    source: data.source as SavedSheet["source"],
    lines: (data.lines ?? []) as SheetLine[],
    equity: toNumber(data.equity),
    savedByName: data.saved_by_name as string | null,
    savedAt: data.saved_at as string,
  };
}

async function loadInvoicesAndPayments(): Promise<{ invoices: SheetInvoice[]; payments: SheetPayment[] }> {
  const [totals, statuses, payments] = await Promise.all([
    fetchAllRows<{ jobber_invoice_id: string; issue_date: string | null; invoice_total: number | string | null }>(
      (from, to) =>
        supabaseServer
          .from("invoice_financials")
          .select("jobber_invoice_id, issue_date, invoice_total")
          .not("jobber_client_id", "is", null)
          .order("jobber_invoice_id", { ascending: true })
          .range(from, to)
    ),
    fetchAllRows<{ jobber_invoice_id: string; status: string | null }>((from, to) =>
      supabaseServer
        .from("jobber_invoices")
        .select("jobber_invoice_id, status")
        .order("jobber_invoice_id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{
      jobber_invoice_id: string | null;
      payment_date: string | null;
      amount: number | string;
      tip_amount: number | string | null;
      transaction_status: string | null;
    }>((from, to) =>
      supabaseServer
        .from("jobber_payments")
        .select("jobber_invoice_id, payment_date, amount, tip_amount, transaction_status")
        .order("jobber_payment_id", { ascending: true })
        .range(from, to)
    ),
  ]);
  fail("invoices", totals.error);
  fail("invoice statuses", statuses.error);
  fail("payments", payments.error);

  const statusById = new Map(statuses.data.map((s) => [s.jobber_invoice_id, s.status]));
  return {
    invoices: totals.data.map((i) => ({
      id: i.jobber_invoice_id,
      issueDate: i.issue_date,
      total: toNumber(i.invoice_total),
      status: statusById.get(i.jobber_invoice_id) ?? null,
    })),
    payments: payments.data.map((p) => ({
      invoiceId: p.jobber_invoice_id ?? "",
      date: p.payment_date,
      amount: toNumber(p.amount),
      tip: toNumber(p.tip_amount),
      // A refund in the CRM is its own negative row, which nets out by
      // itself. Jobber flips the original payment instead.
      refunded: toNumber(p.amount) > 0 && /refund/i.test(p.transaction_status ?? ""),
    })),
  };
}

// Card and bank payments Stripe was still holding, or had sent but the
// bank hadn't received, at the end of `asOf`. Worked back from today's
// balance, so it's right for a past day too.
async function stripeMoneyOn(asOf: string): Promise<{ amount: number; error: string | null }> {
  if (!process.env.STRIPE_SECRET_KEY) return { amount: 0, error: null };
  try {
    const stripe = getStripeClient();
    const end = Date.parse(`${addDays(asOf, 1)}T07:00:00Z`) / 1000; // midnight in Phoenix
    const balance = await stripe.balance.retrieve();
    let cents = [...balance.available, ...balance.pending]
      .filter((b) => b.currency === "usd")
      .reduce((t, b) => t + b.amount, 0);
    for await (const t of stripe.balanceTransactions.list({ limit: 100, created: { gte: end } })) {
      cents -= t.net;
    }
    for await (const p of stripe.payouts.list({ limit: 100, created: { gte: end - 21 * 86400, lt: end } })) {
      const arrives = new Date(p.arrival_date * 1000).toISOString().slice(0, 10);
      if (arrives > asOf && p.status !== "failed" && p.status !== "canceled") cents += p.amount;
    }
    return { amount: round2(cents / 100), error: null };
  } catch (error) {
    return { amount: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

async function loadBookAccounts(asOf: string): Promise<BookAccount[]> {
  const [accounts, flags] = await Promise.all([
    getTrackedAccountsWithBalances(asOf),
    supabaseServer.from("bank_accounts").select("id, on_balance_sheet"),
  ]);
  fail("the bank accounts", flags.error);
  const off = new Set((flags.data ?? []).filter((f) => f.on_balance_sheet === false).map((f) => f.id as string));
  return accounts.map((a) => ({ ...a, onSheet: !off.has(a.id) }));
}

type YearEntry = {
  id: string;
  expense_date: string;
  vendor: string | null;
  description: string | null;
  amount: number | string;
  ledger_type: string;
  bank_account_id: string | null;
  owner_id: string | null;
};

const EQUIPMENT_CATEGORIES = new Set([
  "tools_equipment",
  "vehicle",
  "marketing",
  "supplies",
  "office",
  "repairs_maintenance",
  "other",
]);

// Worth asking about: a $500 tool, or anything over $2,500.
function looksLikeEquipment(category: string, amount: number): boolean {
  return EQUIPMENT_CATEGORIES.has(category) && amount >= (category === "tools_equipment" ? 500 : 2500);
}

const textOf = (row: { vendor: string | null; description: string | null }) =>
  row.vendor || row.description || "No description";

async function assetLines(
  asOf: string,
  accounts: BookAccount[],
  equipment: EquipmentRow[],
  items: SheetItem[],
  money: { invoices: SheetInvoice[]; payments: SheetPayment[] }
): Promise<{ lines: SheetLine[]; noBalance: string[]; stripeError: string | null }> {
  const stripe = await stripeMoneyOn(asOf);
  const customers = customerBalances(money.invoices, money.payments, asOf);
  const lines: SheetLine[] = [];
  const noBalance: string[] = [];
  const add = (group: SheetGroup, label: string, amount: number) => {
    if (round2(amount) !== 0) lines.push({ group, label, amount: round2(amount) });
  };

  for (const account of accounts.filter((a) => a.onSheet)) {
    const label = `${account.name ?? "Account"}${account.mask ? ` ...${account.mask}` : ""}`;
    if (account.inAppBalance === null || account.startingBalanceDate > addDays(asOf, 1)) {
      noBalance.push(label);
      continue;
    }
    const group = account.isLoan ? "loan" : account.isCreditCard ? "card" : "cash";
    lines.push({ group, label, amount: account.inAppBalance });
  }
  add("cash", "On its way from Stripe", stripe.amount);
  add("receivable", "Unpaid invoices", customers.owed);
  add("other_liability", "Customers paid ahead", customers.paidAhead);
  for (const item of equipment) add("equipment", item.name, bookValue(item, asOf));
  for (const item of items) add(item.side === "asset" ? "other_asset" : "other_liability", item.name, item.amount);

  return { lines, noBalance, stripeError: stripe.error };
}

async function loadItems(year: number): Promise<SheetItem[]> {
  const { data, error } = await supabaseServer
    .from("balance_sheet_items")
    .select("id, side, name, amount")
    .eq("year", year)
    .order("created_at", { ascending: true });
  fail("the other items", error);
  return (data ?? []).map((i) => ({
    id: i.id as string,
    side: i.side as SheetItem["side"],
    name: i.name as string,
    amount: toNumber(i.amount),
  }));
}

// What the CRM already knows about a past day, to prefill the form for
// the starting numbers.
export async function knownOnDay(asOf: string): Promise<{ receivable: number; equipment: number }> {
  const [money, equipment] = await Promise.all([loadInvoicesAndPayments(), loadEquipment()]);
  return {
    receivable: customerBalances(money.invoices, money.payments, asOf).owed,
    equipment: round2(equipment.reduce((t, e) => t + bookValue(e, asOf), 0)),
  };
}

export async function loadYearEndBooks(year: number): Promise<YearEndBooks> {
  const today = phoenixToday();
  const start = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const asOf = today < yearEnd ? today : yearEnd;
  const lastYearEnd = `${year - 1}-12-31`;

  const [accounts, equipment, items, money, savedOpening, saved, owners, books, entryRows] = await Promise.all([
    loadBookAccounts(asOf),
    loadEquipment(),
    loadItems(year),
    loadInvoicesAndPayments(),
    loadSavedSheet(lastYearEnd),
    loadSavedSheet(yearEnd),
    loadOwners(),
    loadYear(year),
    fetchAllRows<YearEntry>((from, to) =>
      supabaseServer
        .from("expenses")
        .select("id, expense_date, vendor, description, amount, ledger_type, bank_account_id, owner_id")
        .not("ledger_type", "is", null)
        .gte("expense_date", start)
        .lte("expense_date", asOf)
        .order("expense_date", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);
  fail("the journal", entryRows.error);
  const entries = entryRows.data;

  const { lines, noBalance, stripeError } = await assetLines(asOf, accounts, equipment, items, money);
  const totals = sheetTotals(lines);

  // Nothing saved for last year: work it out, except before the CRM had
  // bank balances.
  let opening = savedOpening;
  if (!opening && year > FIRST_BOOKS_YEAR) {
    const [lastAccounts, lastItems] = await Promise.all([loadBookAccounts(lastYearEnd), loadItems(year - 1)]);
    const last = await assetLines(lastYearEnd, lastAccounts, equipment, lastItems, money);
    opening = {
      asOf: lastYearEnd,
      source: "saved",
      lines: last.lines,
      equity: sheetTotals(last.lines).equity,
      savedByName: null,
      savedAt: "",
    };
  }

  const ownerEntries: OwnerEntry[] = entries
    .filter((e) => e.ledger_type === "owner_draw" || e.ledger_type === "owner_contribution")
    .map((e) => ({
      id: e.id,
      date: e.expense_date,
      text: textOf(e),
      amount: toNumber(e.amount),
      type: e.ledger_type as OwnerEntry["type"],
      ownerId: e.owner_id,
    }));
  const split = ownerTotals(owners, ownerEntries);

  const total = (type: string) =>
    entries.filter((e) => e.ledger_type === type).reduce((t, e) => t + toNumber(e.amount), 0);

  const revenue = books.invoices
    .filter((i) => i.issueDate && i.issueDate <= asOf)
    .reduce((t, i) => t + i.total, 0);
  const spent = books.expenses.filter((e) => e.expense_date <= asOf).reduce((t, e) => t + Number(e.amount ?? 0), 0);
  const inYear = (day: string) => day >= start && day <= asOf;

  // Principal paid on a loan that's marked as not the business's: the
  // cash left, but no debt on this sheet went down.
  const offLoans = new Set(accounts.filter((a) => a.isLoan && !a.onSheet).map((a) => a.id));
  const offLoanPayments = entries
    .filter((e) => e.bank_account_id && offLoans.has(e.bank_account_id))
    .reduce((t, e) => t + loanRowEffect(toNumber(e.amount), [e.description, e.vendor]).effect, 0);

  const walk = opening
    ? explainEquity({
        opening: opening.equity,
        closing: totals.equity,
        steps: [
          { label: "Profit", amount: revenue - spent },
          { label: "Tips from customers", amount: tipsCollected(money.payments, start, asOf) },
          { label: "Interest and dividends", amount: -total("other_income") },
          { label: "Money owners put in", amount: -total("owner_contribution") },
          { label: "Owner draws", amount: -total("owner_draw") },
          {
            label: "Equipment bought, moved out of expenses",
            amount: equipment.filter((e) => e.inExpenses && inYear(e.purchasedOn)).reduce((t, e) => t + e.cost, 0),
          },
          {
            label: "Equipment wear (depreciation)",
            amount: -equipment.reduce((t, e) => t + depreciationInYear(e, year, asOf), 0),
          },
          { label: "Equipment sold", amount: equipment.reduce((t, e) => t + saleGain(e, year, asOf), 0) },
          { label: "Payments on loans left off this sheet", amount: -offLoanPayments },
        ],
      })
    : null;

  // Before every account was being tracked, one side of a transfer is
  // naturally missing.
  const allTracked = accounts.reduce((d, a) => (a.startingBalanceDate > d ? a.startingBalanceDate : d), start);
  const loneTransfers = transfersWithNoMatch(
    entries
      .filter((e) => e.ledger_type === "internal_transfer" && e.bank_account_id && e.expense_date >= allTracked)
      .map((e) => ({ id: e.id, date: e.expense_date, amount: toNumber(e.amount), text: textOf(e) }))
  );

  // The bank only tells us today's balance, so compare against today's.
  const now = asOf === today ? accounts : await getTrackedAccountsWithBalances();
  const onSheet = new Set(accounts.filter((a) => a.onSheet).map((a) => a.id));

  const listed = new Set(equipment.map((e) => e.expenseId));

  return {
    year,
    asOf,
    yearOver: today > yearEnd,
    lines,
    totals,
    opening,
    saved,
    walk,
    owners: split.owners,
    unassignedDraws: split.unassignedDraws,
    unassignedContributions: split.unassignedContributions,
    ownerEntries,
    equipment,
    equipmentIdeas: books.expenses
      .filter((e) => !listed.has(e.id) && looksLikeEquipment(e.category, Number(e.amount ?? 0)))
      .map((e) => ({ id: e.id, date: e.expense_date, text: textOf(e), amount: Number(e.amount) })),
    items,
    accounts,
    accountsWithNoBalance: noBalance,
    offFromBank: now
      .filter((a) => onSheet.has(a.id) && Math.abs(a.difference ?? 0) >= 0.01)
      .map((a) => ({ id: a.id, name: a.name ?? "Account", by: Math.abs(a.difference ?? 0) })),
    loneTransfers,
    unreviewedBankRows: books.unreviewedBankRows,
    stripeError,
  };
}
