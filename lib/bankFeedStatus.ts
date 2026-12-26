// Saves what lib/bankFeedLogic.ts works out about pending charges
// (migration 164).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toNumber } from "@/lib/format";
import { phoenixToday } from "@/lib/phoenixDate";
import { getPlaidClient } from "@/lib/plaid";
import { planStatuses, type BankStatus, type BankTransaction, type StoredRow } from "@/lib/bankFeedLogic";
import type { Transaction } from "plaid";

let columnReady = false;

// False until migration 164 has been run; everything still works without it.
export async function hasBankStatus(): Promise<boolean> {
  if (columnReady) return true;
  const { error } = await supabaseServer.from("expenses").select("bank_status").limit(1);
  columnReady = !error;
  return columnReady;
}

export const STORED_COLUMNS =
  "id, plaid_transaction_id, bank_account_id, amount, expense_date, staff_reviewed, vendor, description";

export type StoredExpense = {
  id: string;
  plaid_transaction_id: string;
  bank_account_id: string | null;
  amount: number | string;
  expense_date: string;
  staff_reviewed: boolean;
  vendor: string | null;
  description: string | null;
  bank_status?: BankStatus | null;
};

export function toStoredRow(row: StoredExpense): StoredRow {
  return {
    id: row.id,
    plaidId: row.plaid_transaction_id,
    accountId: row.bank_account_id,
    amount: toNumber(row.amount),
    date: row.expense_date,
    reviewed: row.staff_reviewed,
    name: row.vendor ?? row.description ?? "",
    status: row.bank_status ?? null,
  };
}

export function toBankTransaction(tx: Transaction, accountId: string): BankTransaction {
  return {
    id: tx.transaction_id,
    accountId,
    amount: tx.amount,
    date: tx.date,
    pending: tx.pending,
    replaces: tx.pending_transaction_id ?? null,
    name: tx.merchant_name ?? tx.name ?? "",
  };
}

function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

// How far back saved charges are checked, and how far back the bank's own
// list goes. The bank's reaches further so a charge whose date someone
// changed isn't mistaken for one the bank dropped.
const CHECK_DAYS = 30;
const BANK_DAYS = 75;

async function recentFromBank(accessToken: string, accounts: Map<string, string>): Promise<BankTransaction[] | null> {
  const client = getPlaidClient();
  const today = phoenixToday();
  const all: Transaction[] = [];
  for (;;) {
    const { data } = await client.transactionsGet({
      access_token: accessToken,
      start_date: daysBefore(today, BANK_DAYS),
      end_date: daysBefore(today, -1),
      options: { count: 500, offset: all.length, account_ids: [...accounts.keys()] },
    });
    all.push(...data.transactions);
    if (all.length >= data.total_transactions) break;
    if (data.transactions.length === 0) return null;
  }
  return all.map((tx) => toBankTransaction(tx, accounts.get(tx.account_id)!));
}

// After a sync: mark each recent charge posted, pending or gone, and clear
// up copies. `accounts` is the bank's account id -> ours. Returns how many
// copies were removed.
export async function refreshBankStatuses(accessToken: string, accounts: Map<string, string>): Promise<{ copiesRemoved: number }> {
  if (accounts.size === 0) return { copiesRemoved: 0 };
  const bank = await recentFromBank(accessToken, accounts);
  if (!bank || bank.length === 0) return { copiesRemoved: 0 };

  const withStatus = await hasBankStatus();
  const { data, error } = await fetchAllRows<StoredExpense>((from, to) =>
    supabaseServer
      .from("expenses")
      .select(withStatus ? `${STORED_COLUMNS}, bank_status` : STORED_COLUMNS)
      .in("bank_account_id", [...accounts.values()])
      .not("plaid_transaction_id", "is", null)
      .gte("expense_date", daysBefore(phoenixToday(), CHECK_DAYS))
      .order("id")
      .range(from, to) as unknown as PromiseLike<{ data: StoredExpense[] | null; error: { message: string } | null }>
  );
  if (error) throw new Error(error.message);

  const plan = planStatuses(data.map(toStoredRow), bank);
  if (!plan) {
    console.error("Bank status check skipped: the bank's list is missing too many saved charges.");
    return { copiesRemoved: 0 };
  }

  let copiesRemoved = 0;

  for (const { rowId, tx, extraRowId } of plan.become) {
    // The copy gives up the bank's id first (it has to be unique), and is
    // deleted last, so stopping partway never loses the charge.
    if (extraRowId) {
      const { error: freeError } = await supabaseServer
        .from("expenses")
        .update({ plaid_transaction_id: null })
        .eq("id", extraRowId);
      if (freeError) continue;
    }
    const { error: becomeError } = await supabaseServer
      .from("expenses")
      .update(postedFields(tx, withStatus))
      .eq("id", rowId);
    if (becomeError) {
      if (extraRowId) {
        await supabaseServer.from("expenses").update({ plaid_transaction_id: tx.id }).eq("id", extraRowId);
      }
      continue;
    }
    if (extraRowId) {
      await supabaseServer.from("expenses").delete().eq("id", extraRowId);
      copiesRemoved++;
    }
  }

  for (const id of plan.drop) {
    const { error: dropError } = await supabaseServer.from("expenses").delete().eq("id", id);
    if (!dropError) copiesRemoved++;
  }

  if (withStatus) {
    for (const status of ["posted", "pending", "gone"] as const) {
      const ids = plan.statuses.filter((s) => s.status === status).map((s) => s.rowId);
      for (let i = 0; i < ids.length; i += 100) {
        await supabaseServer.from("expenses").update({ bank_status: status }).in("id", ids.slice(i, i + 100));
      }
    }
  }

  return { copiesRemoved };
}

// What a saved charge takes from the bank when it turns into the posted
// one. Its category, name and notes stay as they were.
export function postedFields(tx: BankTransaction, withStatus: boolean) {
  return {
    plaid_transaction_id: tx.id,
    amount: tx.amount,
    expense_date: tx.date,
    ...(withStatus ? { bank_status: (tx.pending ? "pending" : "posted") as BankStatus } : {}),
    updated_at: new Date().toISOString(),
  };
}
