"use client";

// The month's expenses, one card per category. A card opens to its charges,
// and a vendor with several (Stripe fees come in by the dozen) is one line
// that opens again. Rows are only drawn once something is opened.
import { useState } from "react";
import { Chevron, OpenCard } from "@/app/components/Cards";
import { formatCurrencyPrecise as formatCurrency, toNumber } from "@/lib/format";
import { groupByCategory, groupByVendor, matchesSearch, type CategoryGroup, type VendorGroup } from "@/lib/expenseGroups";
import ExpenseRowItem, { type ExpenseRow } from "./ExpenseRowItem";
import { expenseCategoryLabel } from "./constants";

const charges = (n: number) => `${n} ${n === 1 ? "charge" : "charges"}`;

export default function ExpenseList({ expenses }: { expenses: ExpenseRow[] }) {
  const [search, setSearch] = useState("");
  const found = search.trim() ? expenses.filter((expense) => matchesSearch(expense, search)) : null;
  const groups = groupByCategory(expenses);
  const half = Math.ceil(groups.length / 2);

  return (
    <>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Find an expense by vendor, note or amount"
        aria-label="Find an expense"
        className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 lg:max-w-md"
      />

      {found ? (
        <div className="mt-3">
          <p className="text-sm text-[#6b705c]">
            {charges(found.length)}, {formatCurrency(found.reduce((sum, expense) => sum + toNumber(expense.amount), 0))}
          </p>
          <div className="mt-2 grid items-start gap-2 lg:grid-cols-2">
            {found.map((expense) => (
              <ExpenseRowItem key={expense.id} expense={expense} />
            ))}
          </div>
        </div>
      ) : (
        // Two separate columns, so opening a card doesn't leave a hole beside it.
        <div className="mt-3 grid items-start gap-2 lg:grid-cols-2">
          {[groups.slice(0, half), groups.slice(half)].map((column, index) => (
            <div key={index} className="min-w-0 space-y-2">
              {column.map((group) => (
                <CategoryCard key={group.category} group={group} />
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function CategoryCard({ group }: { group: CategoryGroup<ExpenseRow> }) {
  const [open, setOpen] = useState(false);
  const vendors = groupByVendor(group.rows);

  return (
    <OpenCard
      title={expenseCategoryLabel(group.category)}
      sub={`${charges(group.rows.length)} · ${vendors.map((vendor) => vendor.name).join(", ")}`}
      value={formatCurrency(group.total)}
      note={group.needsReview > 0 && <span className="font-semibold text-[#9c7a20]">{group.needsReview} to review</span>}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && (
        <div className="space-y-2 py-1.5">
          {vendors.map((vendor) =>
            vendor.rows.length > 2 ? (
              <VendorLine key={vendor.name} vendor={vendor} />
            ) : (
              vendor.rows.map((expense) => <ExpenseRowItem key={expense.id} expense={expense} under="category" />)
            )
          )}
        </div>
      )}
    </OpenCard>
  );
}

function VendorLine({ vendor }: { vendor: VendorGroup<ExpenseRow> }) {
  const [open, setOpen] = useState(false);

  return (
    <details className="group/vendor rounded-xl bg-[#f7f6f1]" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{vendor.name}</p>
          <p className="text-xs text-[#6b705c]">{charges(vendor.rows.length)}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-sm font-bold">
          {formatCurrency(vendor.total)}
          <Chevron className="group-open/vendor:rotate-180" />
        </span>
      </summary>
      {open && (
        <div className="max-h-96 space-y-1.5 overflow-y-auto px-2 pb-2">
          {vendor.rows.map((expense) => (
            <div key={expense.id} className="rounded-xl bg-white">
              <ExpenseRowItem expense={expense} under="vendor" />
            </div>
          ))}
        </div>
      )}
    </details>
  );
}
