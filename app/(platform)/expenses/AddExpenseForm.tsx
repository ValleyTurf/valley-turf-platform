"use client";

import { addExpense } from "./actions";
import { phoenixToday } from "@/lib/phoenixDate";
import CategoryAndJobCostingFields from "./CategoryAndJobCostingFields";

const inputClasses =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
const labelClasses = "text-xs font-bold text-[#9c7a20]";

function todayLocal(): string {
  return phoenixToday();
}

export default function AddExpenseForm() {
  return (
    <form
      action={addExpense}
      className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div>
        <label htmlFor="vendor" className={labelClasses}>
          Vendor
        </label>
        <input
          id="vendor"
          name="vendor"
          type="text"
          placeholder="e.g. Home Depot"
          className={inputClasses}
        />
      </div>

      <CategoryAndJobCostingFields defaultCategory="other" />

      <div>
        <label htmlFor="amount" className={labelClasses}>
          Amount
        </label>
        <input
          id="amount"
          name="amount"
          type="number"
          step="0.01"
          // No min -- a refund/credit (a Nellis Auction return, say) is a
          // legitimate negative amount here (2026-10-19), not a typo to
          // block. lib/.../actions.ts's cleanAmount never enforced a
          // sign either; this was just a leftover from before the app
          // handled credits at all.
          required
          placeholder="0.00"
          className={inputClasses}
        />
      </div>

      <div>
        <label htmlFor="expense_date" className={labelClasses}>
          Date
        </label>
        <input
          id="expense_date"
          name="expense_date"
          type="date"
          defaultValue={todayLocal()}
          className={inputClasses}
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-2">
        <label htmlFor="description" className={labelClasses}>
          Description
        </label>
        <input
          id="description"
          name="description"
          type="text"
          placeholder="What was this for?"
          className={inputClasses}
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-3">
        <label htmlFor="notes" className={labelClasses}>
          Notes
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={2}
          className={inputClasses}
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-3">
        <button
          type="submit"
          className="rounded-lg bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
        >
          Add Expense
        </button>
      </div>
    </form>
  );
}
