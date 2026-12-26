// Bank feed, Phase 2 of the QuickBooks replacement. Pulls new
// transactions for every connected bank account and writes them into
// the `expenses` table -- same dry-run-by-default, admin-gated,
// ?apply=true-to-write shape as
// app/api/expenses/import-quickbooks/route.ts, adapted for a paginated
// external API instead of a CSV upload.
//
// Idempotency: `plaid_transaction_id` is a real unique ID Plaid assigns
// per transaction, so re-running this (even with ?apply=true) never
// double-imports -- strictly better than the QuickBooks importer's
// date+amount+category+vendor heuristic, which this doesn't need.
//
// Dry run never persists the new cursor onto `bank_connections` -- only
// an applied run advances it. That's what makes "preview, then commit"
// safe here: calling /transactions/sync with the same stored cursor
// twice returns the same data both times, since Plaid's own
// cursor state is driven entirely by what cursor we pass it, not by
// whether we've called it before.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";
import { recordAuditLog } from "@/lib/auditLog";
import { describePlaidError, getAccountBalances } from "@/lib/plaid";
import { syncLoanInterestExpenses } from "@/lib/loanInterest";
import { syncTransactions } from "@/lib/plaidTransactions";
import { mapPlaidCategory, mapPlaidDeposit } from "@/lib/plaidCategoryMap";
import { expenseCategoryLabel } from "@/app/(platform)/expenses/constants";
import type { ExpenseCategory, LedgerType } from "@/app/(platform)/expenses/constants";
import { loadEnabledRules, outcomeOfRule, recordRuleUse } from "@/lib/expenseRules";
import { findMatchingRule, type CategoryRule } from "@/lib/expenseRuleMatching";
import { selectByIds } from "@/lib/selectByIds";
import { matchPosted, type BankStatus } from "@/lib/bankFeedLogic";
import {
  hasBankStatus,
  postedFields,
  refreshBankStatuses,
  STORED_COLUMNS,
  toBankTransaction,
  toStoredRow,
  type StoredExpense,
} from "@/lib/bankFeedStatus";
import type { Transaction } from "plaid";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The QuickBooks historical import covers everything through
// 9/30/2026 -- the bank feed picks up from here forward. Anything a
// bank/Plaid link happens to return before this date (first-link
// backfills can reach back further than this) is discarded rather than
// risking a second copy of September.
const BANK_FEED_START_DATE = "2026-10-01";

type BankConnectionRow = {
  id: string;
  plaid_access_token: string;
  cursor: string | null;
  institution_name: string | null;
};


function buildExpenseRow(
  bankAccountIdByPlaidId: Map<string, string>,
  transaction: Transaction
) {
  const { category, needsReview } = mapPlaidCategory(
    transaction.personal_finance_category?.primary ?? null,
    transaction.personal_finance_category?.detailed ?? null
  );

  // Ryan (2026-10-19): a Nellis Auction refund never showed up at all --
  // by design, every negative-amount (money-in) transaction used to be
  // discarded as "a deposit," with no distinction between real income
  // (a paycheck, a transfer between accounts) and a refund of money
  // already spent through this same feed. Plaid's taxonomy doesn't have
  // its own "refund" category -- a refund keeps the ORIGINAL purchase's
  // category (e.g. GENERAL_MERCHANDISE for Nellis Auction) with a
  // negative amount, while a true deposit's primary category is
  // TRANSFER_IN or INCOME (see isTrueDeposit below). A refund that
  // passes through here keeps its negative amount, landing as a
  // credit/negative line in its original category rather than a
  // separate "expense."
  const isRefund = transaction.amount < 0;

  return {
    vendor: transaction.merchant_name ?? transaction.name ?? null,
    description: transaction.name ?? null,
    category,
    // Explicit null (rather than leaving the key off) so this matches
    // buildDepositRow's shape -- modifiedUpdates below updates this
    // column on every row regardless of which builder produced it.
    ledger_type: null as LedgerType | null,
    amount: transaction.amount,
    expense_date: transaction.date,
    source: "bank_feed" as const,
    status: needsReview ? ("needs_review" as const) : ("categorized" as const),
    plaid_transaction_id: transaction.transaction_id,
    bank_account_id: bankAccountIdByPlaidId.get(transaction.account_id) ?? null,
    notes: `Bank feed (Plaid)${isRefund ? " -- refund" : ""}. Category: "${
      transaction.personal_finance_category?.detailed ??
      transaction.personal_finance_category?.primary ??
      "unknown"
    }".`,
  };
}

// A true deposit/income/transfer -- as opposed to a refund of a prior
// purchase, which also arrives as a negative (money-in) amount but
// keeps its original purchase's category (Plaid has no dedicated
// "refund" category). Used to be discarded entirely; migration 103
// (bank balance reconciliation) started importing these via
// buildDepositRow below instead, since the running in-app balance
// Ryan asked for ("so I can see balances... and the books are
// balanced") can't be computed from the expense side alone -- it needs
// the deposit side too.
function isTrueDeposit(
  transaction: Transaction
): boolean {
  const primary = transaction.personal_finance_category?.primary ?? null;
  return !primary || primary === "TRANSFER_IN" || primary === "INCOME";
}

// Same combined check the pre-migration-103 code used to decide what
// to discard (transaction.amount < 0 && isTrueDeposit(transaction)) --
// kept as its own helper so the "added" loop and the "modified" loop
// route a transaction to the same builder consistently.
function isDepositTransaction(transaction: Transaction): boolean {
  return transaction.amount < 0 && isTrueDeposit(transaction);
}

// A true deposit becomes a journal entry (migration 096/103), never a
// "real expense" -- it would otherwise land as a giant negative expense
// inflating P&L/job costing/vendor totals. ledger_type is always set
// (mapPlaidDeposit never returns null), and status is always
// needs_review regardless of how confident the guess is -- see
// mapPlaidDeposit's comment for why. Category has no real meaning for
// a journal entry (same as the other four ledger types) -- "other" is
// just a valid placeholder so the NOT NULL category column is
// satisfied.
function buildDepositRow(
  bankAccountIdByPlaidId: Map<string, string>,
  transaction: Transaction
) {
  const { ledgerType } = mapPlaidDeposit(transaction);

  return {
    vendor: transaction.merchant_name ?? transaction.name ?? null,
    description: transaction.name ?? null,
    category: "other" as const,
    ledger_type: ledgerType,
    amount: transaction.amount,
    expense_date: transaction.date,
    source: "bank_feed" as const,
    status: "needs_review" as const,
    plaid_transaction_id: transaction.transaction_id,
    bank_account_id: bankAccountIdByPlaidId.get(transaction.account_id) ?? null,
    notes: `Bank feed (Plaid) -- deposit, defaulted to "${ledgerType}" (confirm on /expenses/journal). Category: "${
      transaction.personal_finance_category?.detailed ??
      transaction.personal_finance_category?.primary ??
      "unknown"
    }".`,
  };
}

// What actually gets written for one transaction: either builder's row,
// with Ryan's own category rules (migration 107) applied on top. Every
// row carries job_costing_treatment (null unless a rule sets it) so a
// batch insert always has the same set of columns.
type SyncRow = Omit<
  ReturnType<typeof buildExpenseRow>,
  "category" | "ledger_type" | "status"
> & {
  category: ExpenseCategory;
  ledger_type: LedgerType | null;
  status: "needs_review" | "categorized";
  job_costing_treatment: "one_time" | null;
};

// A matching rule is Ryan having already answered "what is this?" for
// that name, so it overrides Plaid's guess AND clears Needs Review --
// including for deposits/journal entries, which otherwise always land
// in Needs Review precisely because nobody had answered yet.
function applyCategoryRule(
  row: ReturnType<typeof buildExpenseRow> | ReturnType<typeof buildDepositRow>,
  rules: CategoryRule[],
  ruleUse: Map<string, number>
): SyncRow {
  const base: SyncRow = { ...row, job_costing_treatment: null };

  const rule = findMatchingRule(rules, {
    vendor: row.vendor,
    description: row.description,
    amount: row.amount,
  });
  const outcome = rule ? outcomeOfRule(rule) : null;

  if (!rule || !outcome) return base;

  ruleUse.set(rule.id, (ruleUse.get(rule.id) ?? 0) + 1);

  return {
    ...base,
    category: outcome.category,
    ledger_type: outcome.ledger_type,
    job_costing_treatment: outcome.job_costing_treatment,
    status: "categorized",
    notes: `${row.notes} Categorized by your rule for "${rule.matchText}".`,
  };
}

export async function POST(request: NextRequest) {
  let actor;

  try {
    actor = await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const apply = request.nextUrl.searchParams.get("apply") === "true";

  const { data: connections, error: connectionsError } = await supabaseServer
    .from("bank_connections")
    .select("id, plaid_access_token, cursor, institution_name")
    .eq("status", "active");

  if (connectionsError) {
    return NextResponse.json({ error: connectionsError.message }, { status: 500 });
  }

  if (!connections || connections.length === 0) {
    return NextResponse.json(
      { error: "No connected bank account. Connect one first." },
      { status: 400 }
    );
  }

  const rules = await loadEnabledRules();
  const withStatus = await hasBankStatus();
  // rule id -> how many newly added transactions it categorized this run.
  const ruleUse = new Map<string, number>();

  const summary = {
    connections: [] as Array<{
      institutionName: string | null;
      added: number;
      depositsImported: number;
      skippedZeroAmount: number;
      skippedBeforeCutoff: number;
      skippedAccountNotTracked: number;
      modified: number;
      modifiedSkippedAlreadyReviewed: number;
      removed: number;
      removedSkippedAlreadyReviewed: number;
      // Pending charges that posted, and leftover copies cleared up.
      posted: number;
      copiesRemoved: number;
      byCategory: Array<{ category: string; label: string; count: number; total: number }>;
      needsReviewCount: number;
      balanceError?: string;
      error?: string;
    }>,
    totalInserted: 0,
    insertErrors: [] as string[],
  };

  for (const connection of connections as BankConnectionRow[]) {
    const connectionSummary = {
      institutionName: connection.institution_name,
      added: 0,
      depositsImported: 0,
      skippedZeroAmount: 0,
      skippedBeforeCutoff: 0,
      skippedAccountNotTracked: 0,
      modified: 0,
      modifiedSkippedAlreadyReviewed: 0,
      removed: 0,
      removedSkippedAlreadyReviewed: 0,
      posted: 0,
      copiesRemoved: 0,
      byCategory: [] as Array<{ category: string; label: string; count: number; total: number }>,
      needsReviewCount: 0,
      balanceError: undefined as string | undefined,
    };

    let syncResult;
    try {
      syncResult = await syncTransactions(
        connection.plaid_access_token,
        connection.cursor
      );
    } catch (error) {
      const message = describePlaidError(error);

      if (apply) {
        await supabaseServer
          .from("bank_connections")
          .update({ status: "error", last_error: message })
          .eq("id", connection.id);
      }

      summary.connections.push({ ...connectionSummary, error: message });
      continue;
    }

    // Mountain America (and plenty of other institutions) force "connect
    // every account" at the Plaid Link consent screen, with no way to
    // deselect individual ones -- so bank_accounts can hold far more
    // than the accounts Ryan actually wants tracked (migration 095).
    // Only an account explicitly marked include_in_expense_sync feeds
    // this map, so a transaction from anything else is skipped below
    // rather than silently imported just because Plaid had access to it.
    const { data: accounts } = await supabaseServer
      .from("bank_accounts")
      .select("id, plaid_account_id")
      .eq("bank_connection_id", connection.id)
      .eq("include_in_expense_sync", true);

    const bankAccountIdByPlaidId = new Map(
      (accounts ?? []).map((a) => [a.plaid_account_id as string, a.id as string])
    );

    // Rows already saved for anything this sync changes: updates, removals,
    // and the pending charge behind a newly posted one.
    const removedIds = new Set(syncResult.removed.map((t) => t.transaction_id));
    const { rows: existingRows, error: existingError } = await selectByIds<StoredExpense>(
      "expenses",
      withStatus ? `${STORED_COLUMNS}, bank_status` : STORED_COLUMNS,
      "plaid_transaction_id",
      [
        ...new Set([
          ...syncResult.modified.map((t) => t.transaction_id),
          ...removedIds,
          ...syncResult.added.flatMap((t) => (t.pending_transaction_id ? [t.pending_transaction_id] : [])),
        ]),
      ]
    );
    if (existingError) {
      // Going on would add second copies. Nothing is lost: the next sync
      // picks up from the same place.
      summary.connections.push({ ...connectionSummary, error: existingError });
      continue;
    }
    const existingByPlaidId = new Map(existingRows.map((row) => [row.plaid_transaction_id, row]));

    const postedFrom = matchPosted(
      syncResult.added
        .filter((t) => bankAccountIdByPlaidId.has(t.account_id))
        .map((t) => toBankTransaction(t, bankAccountIdByPlaidId.get(t.account_id)!)),
      existingRows.map(toStoredRow),
      removedIds
    );
    const postedRowIds = new Set([...postedFrom.values()].map((row) => row.id));
    const postedUpdates: Array<{ id: string; fields: Record<string, unknown> }> = [];

    const byCategory = new Map<string, { count: number; total: number }>();
    const rowsToInsert: (SyncRow & { bank_status?: BankStatus })[] = [];

    for (const transaction of syncResult.added) {
      if (!bankAccountIdByPlaidId.has(transaction.account_id)) {
        connectionSummary.skippedAccountNotTracked += 1;
        continue;
      }

      if (transaction.amount === 0) {
        connectionSummary.skippedZeroAmount += 1;
        continue;
      }

      if (transaction.date < BANK_FEED_START_DATE) {
        connectionSummary.skippedBeforeCutoff += 1;
        continue;
      }

      const isDeposit = isDepositTransaction(transaction);
      const row = applyCategoryRule(
        isDeposit
          ? buildDepositRow(bankAccountIdByPlaidId, transaction)
          : buildExpenseRow(bankAccountIdByPlaidId, transaction),
        rules,
        ruleUse
      );

      // A pending charge that has now posted: the saved one becomes it.
      // Reviewed ones keep their category, name and notes.
      const saved = postedFrom.get(transaction.transaction_id);
      if (saved) {
        const bankFields = postedFields(
          toBankTransaction(transaction, bankAccountIdByPlaidId.get(transaction.account_id)!),
          withStatus
        );
        postedUpdates.push({ id: saved.id, fields: saved.reviewed ? bankFields : { ...row, ...bankFields } });
        connectionSummary.posted += 1;
        continue;
      }

      rowsToInsert.push(
        withStatus ? { ...row, bank_status: transaction.pending ? "pending" : "posted" } : row
      );
      connectionSummary.added += 1;

      if (isDeposit) {
        connectionSummary.depositsImported += 1;
      }

      if (row.status === "needs_review") {
        connectionSummary.needsReviewCount += 1;
      }

      // Deposits always carry category "other" (it isn't a real
      // category for them -- see buildDepositRow) so they're left out
      // of the by-category breakdown, which exists to help Ryan spot
      // real-expense miscategorization, not journal entries.
      if (!row.ledger_type) {
        const existing = byCategory.get(row.category) ?? { count: 0, total: 0 };
        existing.count += 1;
        existing.total += row.amount;
        byCategory.set(row.category, existing);
      }
    }

    connectionSummary.byCategory = Array.from(byCategory.entries())
      .map(([category, stats]) => ({
        category,
        label: expenseCategoryLabel(category),
        count: stats.count,
        total: Math.round(stats.total * 100) / 100,
      }))
      .sort((a, b) => b.total - a.total);

    const modifiedUpdates: Array<{ id: string; row: SyncRow }> = [];
    // Rule matches on re-categorized (modified) rows aren't counted as
    // new uses -- the same transaction was already counted when added.
    const modifiedRuleUse = new Map<string, number>();
    for (const transaction of syncResult.modified) {
      const existing = existingByPlaidId.get(transaction.transaction_id);

      // Already untracked (never imported, or its account was later
      // turned off) -- nothing here for Plaid's update to apply to.
      if (!existing || !bankAccountIdByPlaidId.has(transaction.account_id)) continue;

      if (existing.staff_reviewed) {
        // Ryan already opened and confirmed/edited this row -- his
        // correction wins, Plaid's update is skipped rather than
        // silently overwriting it. (Migration 098: this used to check
        // `status !== "needs_review"`, which also fires the instant a
        // transaction auto-categorizes with no human involved at all --
        // that's exactly what ate the real 10/13 correction to a $1.00
        // pending placeholder.) A charge that is still pending is the
        // exception: its amount isn't final (a gas pump's hold), so the
        // bank's amount and date still come through.
        if (existing.bank_status === "pending") {
          postedUpdates.push({
            id: existing.id,
            fields: postedFields(
              toBankTransaction(transaction, bankAccountIdByPlaidId.get(transaction.account_id)!),
              withStatus
            ),
          });
          connectionSummary.modified += 1;
          continue;
        }
        connectionSummary.modifiedSkippedAlreadyReviewed += 1;
        continue;
      }

      // Same builder choice as the "added" loop -- a deposit that was
      // pending (e.g. a Jobber payout not yet settled) can come back
      // through here once it posts, and needs the same ledger_type
      // treatment, not buildExpenseRow's "real expense" shape.
      const row = applyCategoryRule(
        isDepositTransaction(transaction)
          ? buildDepositRow(bankAccountIdByPlaidId, transaction)
          : buildExpenseRow(bankAccountIdByPlaidId, transaction),
        rules,
        modifiedRuleUse
      );

      modifiedUpdates.push({ id: existing.id, row });
      connectionSummary.modified += 1;
    }

    const idsToDelete: string[] = [];
    for (const removedTransaction of syncResult.removed) {
      const existing = existingByPlaidId.get(removedTransaction.transaction_id);

      // Already turned into its posted version above.
      if (!existing || postedRowIds.has(existing.id)) continue;

      // A pending charge the bank dropped never went through, reviewed or
      // not. Anything else someone reviewed is kept, and marked as gone
      // from the bank by refreshBankStatuses below.
      if (existing.staff_reviewed && existing.bank_status !== "pending") {
        connectionSummary.removedSkippedAlreadyReviewed += 1;
        continue;
      }

      idsToDelete.push(existing.id);
      connectionSummary.removed += 1;
    }

    if (apply) {
      const errorsBefore = summary.insertErrors.length;

      for (const update of postedUpdates) {
        const { error } = await supabaseServer.from("expenses").update(update.fields).eq("id", update.id);
        if (error) {
          summary.insertErrors.push(`${connection.institution_name ?? "connection"} posted charge: ${error.message}`);
        }
      }

      if (rowsToInsert.length > 0) {
        const BATCH_SIZE = 200;
        for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
          const batch = rowsToInsert.slice(i, i + BATCH_SIZE);
          const { data, error } = await supabaseServer
            .from("expenses")
            // Skips any already saved, so a sync that stopped partway can
            // simply run again.
            .upsert(batch, { onConflict: "plaid_transaction_id", ignoreDuplicates: true })
            .select("id");

          if (error) {
            summary.insertErrors.push(
              `${connection.institution_name ?? "connection"} batch at row ${i}: ${error.message}`
            );
            continue;
          }

          summary.totalInserted += data?.length ?? 0;
        }
      }

      for (const update of modifiedUpdates) {
        await supabaseServer
          .from("expenses")
          .update({
            vendor: update.row.vendor,
            description: update.row.description,
            category: update.row.category,
            ledger_type: update.row.ledger_type,
            job_costing_treatment: update.row.job_costing_treatment,
            amount: update.row.amount,
            expense_date: update.row.expense_date,
            status: update.row.status,
            notes: update.row.notes,
            updated_at: new Date().toISOString(),
          })
          .eq("id", update.id);
      }

      if (idsToDelete.length > 0) {
        await supabaseServer.from("expenses").delete().in("id", idsToDelete);
      }

      await supabaseServer
        .from("bank_connections")
        .update({
          // Stay put if something didn't save, so the next sync gets it.
          ...(summary.insertErrors.length === errorsBefore ? { cursor: syncResult.nextCursor } : {}),
          last_synced_at: new Date().toISOString(),
          status: "active",
          last_error: null,
        })
        .eq("id", connection.id);

      // Mark what's pending, and clear up copies from before the sync
      // handled posting. Not worth failing the sync over.
      try {
        const { copiesRemoved } = await refreshBankStatuses(connection.plaid_access_token, bankAccountIdByPlaidId);
        connectionSummary.copiesRemoved = copiesRemoved;
      } catch (error) {
        console.error("Bank status check failed:", describePlaidError(error));
      }

      // Bank balance reconciliation (migration 103) -- cache a live
      // balance snapshot per tracked account alongside this sync, so
      // the Bank Feed settings page can show it next to the computed
      // in-app balance without making Ryan wait on a Plaid call just to
      // view that page. Non-fatal: a balance-fetch failure shouldn't
      // mark an otherwise-successful sync as an error (transactions
      // already imported above stay imported either way).
      try {
        const balances = await getAccountBalances(connection.plaid_access_token);

        for (const balance of balances) {
          const accountId = bankAccountIdByPlaidId.get(balance.accountId);
          if (!accountId) continue;

          await supabaseServer
            .from("bank_accounts")
            .update({
              live_balance: balance.current ?? balance.available,
              live_balance_as_of: new Date().toISOString(),
            })
            .eq("id", accountId);
        }
      } catch (error) {
        connectionSummary.balanceError = describePlaidError(error);
      }
    }

    summary.connections.push(connectionSummary);
  }

  if (apply) {
    await recordRuleUse(ruleUse);

    // The interest part of any loan payment becomes its own expense row
    // (lib/loanInterest.ts). Non-fatal: the sync itself already succeeded.
    try {
      await syncLoanInterestExpenses({ apply: true });
    } catch (error) {
      console.error("Loan interest split failed:", error);
    }

    await recordAuditLog({
      actor,
      action: "create",
      entityType: "bank_feed_sync",
      entityId: `bank-feed-sync-${new Date().toISOString()}`,
      entityLabel: "Bank feed sync",
      after: {
        rowsImported: summary.totalInserted,
        connections: summary.connections,
      },
      note:
        summary.insertErrors.length > 0
          ? `Completed with ${summary.insertErrors.length} batch error(s): ${summary.insertErrors.join("; ")}`
          : undefined,
    });
  }

  return NextResponse.json({
    success: summary.insertErrors.length === 0,
    dryRun: !apply,
    applied: apply,
    summary,
  });
}
