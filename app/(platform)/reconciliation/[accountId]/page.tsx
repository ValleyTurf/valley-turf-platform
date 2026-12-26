export const dynamic = "force-dynamic";
export const revalidate = 0;

// Per-account drill-down for the Reconciliation report (Ryan,
// 2026-11-03: "...I can click on the account and work to reconciliate
// each of them"). The full transaction list for one account, oldest to
// newest, each with the running balance right after it (same
// convention as a bank statement/check register), newest shown first
// to match every other list in this app. Reuses ExpenseRowItem as-is
// (same full edit capability -- category, ledger_type, amount, date,
// notes -- as /expenses and /expenses/journal already give, just
// scoped to one account) rather than building a second editor.
import Link from "@/app/components/Link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { getTrackedAccountsWithBalances } from "@/lib/bankReconciliation";
import { hasBankStatus } from "@/lib/bankFeedStatus";
import { toNumber, formatCurrencyPrecise as formatCurrency, formatDateOnly } from "@/lib/format";
import ExpenseRowItem, { type ExpenseRow } from "../../expenses/ExpenseRowItem";
import StartingBalanceForm from "../StartingBalanceForm";
import { loanRowEffect } from "@/lib/loanPayments";
import { syncLoanInterestExpenses } from "@/lib/loanInterest";
import { recordLoanInterest } from "../actions";

const ROW_COLUMNS =
  "id, vendor, description, category, ledger_type, amount, expense_date, notes, created_by_name, status, job_costing_treatment, amortization_end_date";

type PageProps = {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<{ status?: string }>;
};

function formatDate(value: string | null) {
  if (!value) {
    return "Never";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export default async function ReconciliationAccountPage({
  params,
  searchParams,
}: PageProps) {
  const { accountId } = await params;
  const { status } = await searchParams;
  const showingNeedsReview = status === "needs_review";

  const accounts = await getTrackedAccountsWithBalances();
  const account = accounts.find((a) => a.id === accountId);

  if (!account) {
    notFound();
  }

  const withStatus = await hasBankStatus();

  // Paged: one request returns at most 1000 rows, and the running balance
  // below needs every row since the starting balance.
  const { data, error } = await fetchAllRows<ExpenseRow>((from, to) => {
    let query = supabaseServer
      .from("expenses")
      .select(
        withStatus
          ? `${ROW_COLUMNS}, bank_status`
          : ROW_COLUMNS
      )
      .eq("bank_account_id", accountId);

    if (account.startingBalance !== null) {
      query = query.gte("expense_date", account.startingBalanceDate);
    }

    if (showingNeedsReview) {
      query = query.eq("status", "needs_review");
    }

    return query
      .order("expense_date", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{
      data: ExpenseRow[] | null;
      error: { message: string } | null;
    }>;
  });

  // Pending charges the bank doesn't count yet are listed on their own, so
  // the running balance below ends where the bank's does.
  const notCounted = new Set(account.notCounted.ids);
  const allRows = (data ?? []) as ExpenseRow[];
  const waitingRows = allRows.filter((row) => notCounted.has(row.id)).reverse();
  const rowsAscending = allRows.filter((row) => !notCounted.has(row.id));

  // Running balance only means anything once there's a starting point
  // to run forward from -- without one, this is just a plain (if
  // account-scoped) list, same as /expenses with no running total.
  // Built with reduce (not a mutated loop variable) -- this runs inside
  // a Server Component's render, which the lint rule above treats the
  // same as a mutable closure in a hook.
  const rowsWithBalance = rowsAscending.reduce<
    { row: ExpenseRow; balance: number }[]
  >((acc, row) => {
    const previousBalance = acc.length > 0 ? acc[acc.length - 1].balance : account.startingBalance ?? 0;
    const movement = account.isLoan
      ? loanRowEffect(toNumber(row.amount), [row.description, row.vendor]).effect
      : toNumber(row.amount);
    // A card shows the amount owed, so a purchase raises it.
    acc.push({ row, balance: account.isCreditCard ? previousBalance + movement : previousBalance - movement });
    return acc;
  }, []);

  const rowsNewestFirst = [...rowsWithBalance].reverse();

  const interestStatus = account.isLoan
    ? await syncLoanInterestExpenses({ accountId })
    : null;

  const isBalanced =
    account.difference !== null && Math.abs(account.difference) < 1;

  return (
    <main
      className="px-4 py-6 sm:p-8"
      style={{ minHeight: "100vh", background: "#faf9f4" }}
    >
      <div style={{ maxWidth: "900px", margin: "0 auto" }}>
        <Link
          href="/reconciliation"
          style={{
            color: "#6b705c",
            textDecoration: "none",
            fontSize: "14px",
            fontWeight: 600,
          }}
        >
          ← Reconciliation
        </Link>

        <h1 style={{ margin: "12px 0 6px", fontSize: "28px", color: "#174734" }}>
          {account.name ?? "Account"}
          {account.mask ? ` ···${account.mask}` : ""}
        </h1>

        {account.institutionName ? (
          <p style={{ margin: "0 0 20px", color: "#6b705c", fontSize: "14px" }}>
            {account.institutionName}
          </p>
        ) : null}

        <section
          style={{
            background: "#ffffff",
            border: "1px solid #ece8dc",
            borderRadius: "16px",
            padding: "20px",
            marginBottom: "24px",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "16px",
              alignItems: "start",
            }}
          >
            <div>
              <p style={{ margin: 0, color: "#6b705c", fontSize: "11px" }}>
                Bank Balance
              </p>
              <p style={{ margin: "2px 0 0", fontWeight: 700, color: "#174734", fontSize: "20px" }}>
                {account.liveBalance !== null ? formatCurrency(account.liveBalance) : "--"}
              </p>
              <p style={{ margin: "2px 0 0", color: "#9c9887", fontSize: "10px" }}>
                {account.liveBalance !== null
                  ? `as of ${formatDate(account.liveBalanceAsOf)}`
                  : "not synced yet"}
              </p>
            </div>

            <div>
              <p style={{ margin: 0, color: "#6b705c", fontSize: "11px" }}>
                In-App Balance
              </p>
              <p style={{ margin: "2px 0 0", fontWeight: 700, color: "#174734", fontSize: "20px" }}>
                {account.countedBalance !== null ? formatCurrency(account.countedBalance) : "Not set"}
              </p>
              <p style={{ margin: "2px 0 0", color: "#9c9887", fontSize: "10px" }}>
                {account.startingBalance !== null
                  ? `since ${formatDateOnly(account.startingBalanceDate)}`
                  : "--"}
              </p>
            </div>

            {account.difference !== null ? (
              <div>
                <p style={{ margin: 0, color: "#6b705c", fontSize: "11px" }}>
                  Difference
                </p>
                <p
                  style={{
                    margin: "2px 0 0",
                    fontWeight: 700,
                    fontSize: "16px",
                    color: isBalanced ? "#166534" : "#92400e",
                  }}
                >
                  {isBalanced
                    ? "Balanced"
                    : formatCurrency(Math.abs(account.difference))}
                </p>
                {!isBalanced ? (
                  <p style={{ margin: "2px 0 0", color: "#9c9887", fontSize: "10px" }}>
                    {account.difference > 0 ? "bank is higher" : "in-app is higher"}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div style={{ marginTop: "16px" }}>
            <StartingBalanceForm
              accountId={account.id}
              startingBalance={account.startingBalance}
              startingBalanceDate={account.startingBalanceDate}
              isCreditCard={account.isCreditCard}
            />
          </div>
        </section>

        {account.isLoan ? (
          <section
            style={{
              background: "#e0f2fe",
              border: "1px solid #bae6fd",
              borderRadius: "12px",
              padding: "14px 16px",
              marginBottom: "20px",
              color: "#075985",
              fontSize: "13px",
            }}
          >
            This is a loan. Each payment lowers the balance by its principal
            only, read from the PRINCIPAL figure in the payment description;
            the interest part does not change what is owed.
            {interestStatus ? (
              <div style={{ marginTop: "10px" }}>
                <div>
                  Interest recorded as expenses:{" "}
                  <strong>
                    {formatCurrency(interestStatus.recordedTotal)} across{" "}
                    {interestStatus.recordedCount}{" "}
                    {interestStatus.recordedCount === 1 ? "payment" : "payments"}
                  </strong>
                  {interestStatus.pendingCount > 0
                    ? `, ${formatCurrency(interestStatus.pendingTotal)} from ${interestStatus.pendingCount} more not yet recorded`
                    : ""}
                  .
                </div>
                {interestStatus.filedAsExpenseCount > 0 ? (
                  <div style={{ marginTop: "4px" }}>
                    {interestStatus.filedAsExpenseCount} payment
                    {interestStatus.filedAsExpenseCount === 1 ? " is" : "s are"}{" "}
                    filed as a regular expense, so no separate interest row is
                    added for {interestStatus.filedAsExpenseCount === 1 ? "it" : "them"}.
                  </div>
                ) : null}
                {interestStatus.pendingCount > 0 ? (
                  <form action={recordLoanInterest.bind(null, account.id)} style={{ marginTop: "10px" }}>
                    <button
                      type="submit"
                      style={{
                        border: "1px solid #075985",
                        background: "#075985",
                        color: "#ffffff",
                        padding: "8px 14px",
                        borderRadius: "10px",
                        fontWeight: 700,
                        fontSize: "13px",
                        cursor: "pointer",
                      }}
                    >
                      Record interest as expenses
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {account.startingBalance === null ? (
          <section
            style={{
              background: "#fef3c7",
              border: "1px solid #fde68a",
              borderRadius: "12px",
              padding: "14px 16px",
              marginBottom: "20px",
              color: "#92400e",
              fontSize: "13px",
            }}
          >
            Set a starting balance above to see a running balance next to
            each transaction below.
          </section>
        ) : null}

        {waitingRows.length > 0 ? (
          <section className="mb-6 rounded-2xl bg-white p-5 shadow">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold">Not in the bank&apos;s balance yet</h2>
              <p className="font-bold">{formatCurrency(account.notCounted.total)}</p>
            </div>
            <div className="mt-4 space-y-3">
              {waitingRows.map((row) => (
                <ExpenseRowItem key={row.id} expense={row} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl bg-white p-5 shadow">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">
              Transactions{" "}
              <span className="font-normal text-[#6b705c]">
                ({rowsNewestFirst.length})
              </span>
            </h2>

            {showingNeedsReview ? (
              <Link
                href={`/reconciliation/${accountId}`}
                className="rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm font-semibold text-[#174734] hover:bg-[#f7f6f1]"
              >
                Show all
              </Link>
            ) : (
              <Link
                href={`/reconciliation/${accountId}?status=needs_review`}
                className="rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm font-semibold text-[#174734] hover:bg-[#f7f6f1]"
              >
                Needs review only{account.reviewCount > 0 ? ` (${account.reviewCount})` : ""}
              </Link>
            )}
          </div>

          {error && (
            <p className="mt-4 font-bold text-red-700">
              Couldn&apos;t load transactions: {error.message}
            </p>
          )}

          <div className="mt-6 space-y-3">
            {rowsNewestFirst.length === 0 ? (
              <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                {showingNeedsReview
                  ? "Nothing left to review for this account."
                  : "No transactions for this account yet."}
              </p>
            ) : (
              rowsNewestFirst.map(({ row, balance }) => (
                <ExpenseRowItem
                  key={row.id}
                  expense={row}
                  runningBalance={account.startingBalance !== null ? balance : undefined}
                />
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
