"use client";

// Extracted out of app/(platform)/expenses/page.tsx (2026-10-05) so the
// P&L month drill-down (app/(platform)/revenue/profit-loss/[month]/page.tsx)
// can reuse the exact same editable row -- Ryan: "I want to see a full
// P&L by clicking on the month, so I can see the breakdown of everything
// that falls into those categories so I can adjust as necessary." That
// page needed real edit capability, not just a read-only list, and
// duplicating this form would mean the two could drift out of sync
// (a category added to one list but not the other, a field one page
// lets you edit and the other doesn't).
//
// The edit form is only built once a row is opened. Building one for every
// row made Totals by Vendor a 21 MB page (2026-12-25).
import { useState } from "react";
import { updateExpense, deleteExpense } from "./actions";
import {
  inputClasses,
  expenseCategoryLabel,
  ledgerTypeLabel,
  jobCostingTreatmentLabel,
  type ExpenseCategory,
  type LedgerType,
} from "./constants";
import CategoryAndJobCostingFields from "./CategoryAndJobCostingFields";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import {
  toNumber,
  formatCurrencyPrecise as formatCurrency,
  formatDateOnly as formatDate,
} from "@/lib/format";

export type ExpenseRow = {
  id: string;
  vendor: string | null;
  description: string | null;
  category: string;
  amount: number | string;
  expense_date: string;
  notes: string | null;
  created_by_name: string | null;
  status: string;
  job_costing_treatment: "one_time" | "amortized" | null;
  amortization_end_date: string | null;
  ledger_type: LedgerType | null;
  // Only read by Reconciliation (migration 164).
  bank_status?: "posted" | "pending" | "gone" | null;
};

export default function ExpenseRowItem({
  expense,
  runningBalance,
  under,
}: {
  expense: ExpenseRow;
  // Reconciliation register (app/(platform)/reconciliation/[accountId])
  // -- the account balance right after this transaction, so Ryan can
  // read the list top-to-bottom like a bank statement. Undefined
  // everywhere else (the plain Expenses/Journal lists aren't scoped to
  // one account, so a running balance wouldn't mean anything there).
  runningBalance?: number;
  // Already listed under its category, or under its category and vendor, so
  // the row doesn't repeat it.
  under?: "category" | "vendor";
}) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="rounded-xl border border-[#e7e2d5] px-3 py-2"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold">
            <span className="min-w-0 truncate">
              {under === "vendor" ? formatDate(expense.expense_date) : expense.vendor || expense.description || "Expense"}
              {under === "vendor" && expense.vendor && expense.description && expense.description !== expense.vendor && (
                <span className="ml-2 text-xs font-normal text-[#6b705c]">{expense.description}</span>
              )}
            </span>
            {expense.status === "needs_review" && (
              <span className="shrink-0 rounded-full bg-[#9c7a20]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
                Needs Review
              </span>
            )}
            {expense.bank_status === "pending" && (
              <span className="shrink-0 rounded-full bg-[#f0ece2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#5b5f4f]">
                Pending
              </span>
            )}
            {expense.bank_status === "gone" && (
              <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-800">
                Bank removed it
              </span>
            )}
            {expense.ledger_type && (
              <span className="shrink-0 rounded-full bg-[#1d4ed8]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1d4ed8]">
                {ledgerTypeLabel(expense.ledger_type)}
              </span>
            )}
            {expense.job_costing_treatment && (
              <span className="shrink-0 rounded-full bg-[#174734]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#174734]">
                {jobCostingTreatmentLabel(expense.job_costing_treatment)}
              </span>
            )}
          </p>
          {under !== "vendor" && (
            <p className="text-xs text-[#6b705c]">
              {!under && `${expenseCategoryLabel(expense.category)} · `}
              {formatDate(expense.expense_date)}
              {expense.created_by_name ? ` · ${expense.created_by_name}` : ""}
            </p>
          )}
        </div>

        <div className="shrink-0 text-right">
          <p className="text-sm font-bold">{formatCurrency(expense.amount)}</p>
          {runningBalance !== undefined && (
            <p className="text-[11px] text-[#9c9684]">
              Balance: {formatCurrency(runningBalance)}
            </p>
          )}
        </div>
      </summary>

      {open && <div className="mt-4 border-t border-[#e7e2d5] pt-4">
        <form
          action={updateExpense.bind(null, expense.id)}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-[#9c7a20]">
                Vendor
              </label>
              <input
                name="vendor"
                type="text"
                defaultValue={expense.vendor ?? ""}
                className={inputClasses}
              />
            </div>

            <CategoryAndJobCostingFields
              defaultCategory={expense.category as ExpenseCategory}
              defaultTreatment={expense.job_costing_treatment}
              defaultAmortizationEndDate={expense.amortization_end_date}
              defaultLedgerType={expense.ledger_type}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-[#9c7a20]">
                Amount ($)
              </label>
              <input
                name="amount"
                type="number"
                step="0.01"
                // No min -- see AddExpenseForm.tsx's matching comment
                // (2026-10-19): a refund/credit is a legitimate negative
                // amount, not a typo to block.
                defaultValue={toNumber(expense.amount)}
                required
                className={inputClasses}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#9c7a20]">
                Date
              </label>
              <input
                name="expense_date"
                type="date"
                defaultValue={expense.expense_date}
                className={inputClasses}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#9c7a20]">
              Description
            </label>
            <input
              name="description"
              type="text"
              defaultValue={expense.description ?? ""}
              className={inputClasses}
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#9c7a20]">Notes</label>
            <textarea
              name="notes"
              rows={2}
              defaultValue={expense.notes ?? ""}
              className={inputClasses}
            />
          </div>

          {/* Bank feed category rules (migration 107). Plain form fields
              on purpose; updateExpense reads these two names. */}
          <div className="rounded-lg bg-[#f7f6f1] px-3 py-2">
            <label className="flex items-center gap-2 text-xs font-bold text-[#174734]">
              <input type="checkbox" name="remember_rule" />
              Remember this for future bank transactions
            </label>
            <div className="mt-2">
              <label className="text-xs text-[#6b705c]">
                Applies when the transaction name contains
              </label>
              <input
                name="rule_match_text"
                type="text"
                defaultValue={expense.vendor ?? expense.description ?? ""}
                className={inputClasses}
              />
              <p className="mt-1 text-[11px] text-[#6b705c]">
                Trim this down to the part that never changes (leave off
                reference numbers and dates). Only used if the box above is
                checked.
              </p>
            </div>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
          >
            Save Changes
          </button>
        </form>

        <form action={deleteExpense.bind(null, expense.id)} className="mt-3">
          <ConfirmSubmitButton
            confirmMessage={`Delete this expense (${expense.vendor ?? expense.description ?? "untitled"})? This can't be undone.`}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50"
          >
            Delete Expense
          </ConfirmSubmitButton>
        </form>
      </div>}
    </details>
  );
}
