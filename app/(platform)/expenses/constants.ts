// Single source of truth for the expense category list -- matches the
// check constraint in supabase/migrations/088_split_expense_categories.sql
// (which supersedes 087's original, narrower list). Shared between the
// add form, the row editor, and the P&L grouping this feeds, so there's
// one place to add/rename a category rather than three.
//
// "office", "supplies", "tools_equipment", and "repairs_maintenance" used
// to all be one "Other"/"Office & Supplies" catch-all -- split out per
// Ryan (2026-10-04): "I think Other is too broad still. Should we have a
// category for Supplies as well as Tools, Equipment and Machinery, then
// Repairs and Maintenance also. I think you have Office and Supplies the
// same, they should be split." See that migration for the one-time
// backfill that reclassified already-imported rows using the original
// QuickBooks category recorded in each row's notes.
export type ExpenseCategory =
  | "cost_of_service"
  | "fuel"
  | "payroll"
  | "marketing"
  | "software"
  | "insurance"
  | "vehicle"
  | "office"
  | "supplies"
  | "tools_equipment"
  | "repairs_maintenance"
  | "professional"
  | "bank_fees"
  | "rent_utilities"
  | "taxes_licenses"
  | "interest"
  | "other";

// "group" is for the P&L/job-costing wiring -- cogs rolls up under Cost
// of Service, payroll gets its own line (Gusto runs payroll itself, but
// the P&L still needs to show the cost), everything else is a plain
// operating expense.
//
// Fuel moved from cogs to opex and was relabeled "Vehicle (Fuel)" per
// Ryan (2026-10-05): "Can we move Fuel out of COGS and move it to
// expenses and maybe rename to Vehicle (Fuel)?" -- pairs it with the
// existing "Vehicle (Non-Fuel)" category instead of standing alone
// under Cost of Goods Sold. Both P&L pages derive their cogs/payroll/opex
// groupings straight from this `group` field, so moving it here is the
// whole change -- it reclassifies existing rows without touching any
// dollar amount (Net Operating Income is unaffected; only which bucket
// Fuel's total lands in changes).
export const EXPENSE_CATEGORIES: {
  value: ExpenseCategory;
  label: string;
  group: "cogs" | "payroll" | "opex";
}[] = [
  { value: "cost_of_service", label: "Cost of Service", group: "cogs" },
  { value: "fuel", label: "Vehicle (Fuel)", group: "opex" },
  { value: "payroll", label: "Payroll", group: "payroll" },
  { value: "marketing", label: "Marketing & Advertising", group: "opex" },
  { value: "software", label: "Software & Subscriptions", group: "opex" },
  { value: "insurance", label: "Insurance", group: "opex" },
  { value: "vehicle", label: "Vehicle (Non-Fuel)", group: "opex" },
  { value: "office", label: "Office", group: "opex" },
  { value: "supplies", label: "Supplies", group: "opex" },
  { value: "tools_equipment", label: "Tools, Equipment & Machinery", group: "opex" },
  { value: "repairs_maintenance", label: "Repairs & Maintenance", group: "opex" },
  { value: "professional", label: "Professional & Legal", group: "opex" },
  { value: "bank_fees", label: "Bank & Payment Processing Fees", group: "opex" },
  { value: "rent_utilities", label: "Rent & Utilities", group: "opex" },
  { value: "taxes_licenses", label: "Taxes & Licenses", group: "opex" },
  { value: "interest", label: "Loan Interest", group: "opex" },
  { value: "other", label: "Other", group: "opex" },
];

const LABEL_BY_VALUE = new Map(
  EXPENSE_CATEGORIES.map((c) => [c.value, c.label])
);

export function expenseCategoryLabel(value: string): string {
  return LABEL_BY_VALUE.get(value as ExpenseCategory) ?? value;
}

// Journal entries (migration 096) -- Ryan, 2026-10-13: "should we keep
// the money movements and have a pill that says paid to loan and
// another that says owner draw, or something similar so we can keep
// those records for tax purposes?" `ledger_type` is a second, optional
// classification on top of `category` -- null (the default) means "a
// real expense," any value here means "a money movement, kept for
// S-corp basis/tax records, not counted anywhere a real expense is."
export type LedgerType =
  | "owner_draw"
  | "loan_payment"
  | "internal_transfer"
  | "owner_contribution"
  | "revenue_deposit"
  | "other_income";

export const LEDGER_TYPES: { value: LedgerType; label: string }[] = [
  { value: "owner_draw", label: "Owner Draw" },
  { value: "loan_payment", label: "Paid to Loan" },
  { value: "internal_transfer", label: "Internal Transfer" },
  { value: "owner_contribution", label: "Owner Contribution" },
  // Migration 103 (bank balance reconciliation) -- a deposit that's
  // genuine business revenue already recorded elsewhere (a
  // Jobber/Stripe payout landing in the bank account), not a money
  // movement in the owner-draw/loan/transfer/contribution sense. Kept
  // distinct from those four so it's visible on /expenses/journal for
  // what it actually is, while still excluded from the P&L/job-costing
  // double count the same way the other four are.
  { value: "revenue_deposit", label: "Revenue (Already Recorded)" },
  // Migration 155: money the bank paid us, not a customer.
  { value: "other_income", label: "Interest & Dividends" },
];

const LEDGER_LABEL_BY_VALUE = new Map(
  LEDGER_TYPES.map((t) => [t.value, t.label])
);

export function ledgerTypeLabel(value: string): string {
  return LEDGER_LABEL_BY_VALUE.get(value as LedgerType) ?? value;
}

// Job Costing treatment (migration 093) -- Ryan, 2026-10-15: these rows
// had no visible marker anywhere on /expenses, so there was no way to
// tell at a glance which ones were feeding the Job Costing Analytics
// overhead pool. Short pill labels (vs. the full "One-time job cost" /
// "Amortized over a date range" option text in CategoryAndJobCostingFields)
// since this renders inline next to the vendor name. See
// /expenses/job-costing for the full breakdown these rows feed.
export type JobCostingTreatment = "one_time" | "amortized";

export function jobCostingTreatmentLabel(
  value: string | null | undefined
): string {
  if (value === "one_time") return "Job Costing: One-Time";
  if (value === "amortized") return "Job Costing: Amortized";
  return "";
}

// Text boxes and selects across the expense pages.
export const inputClasses =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
