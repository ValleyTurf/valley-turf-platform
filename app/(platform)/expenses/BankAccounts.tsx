// The bank accounts at the top of Expenses: what the bank says, and whether
// we agree. Each opens its own list of transactions. This was the
// Reconciliation page until 2026-12-31.
import Link from "@/app/components/Link";
import { CARD } from "@/app/components/Cards";
import { getTrackedAccountsWithBalances, type TrackedAccountBalance } from "@/lib/bankReconciliation";
import { accountOrder, accountTitle, bankCheck } from "@/lib/bankAccountCard";
import { formatCurrencyPrecise as formatCurrency } from "@/lib/format";

const GRID = "mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4";
const TONE = {
  good: "bg-green-100 text-green-800",
  off: "bg-amber-100 text-amber-800",
  none: "bg-[#f7f6f1] text-[#6b705c]",
};

export function BankAccountsLoading() {
  return (
    <div className={GRID} aria-hidden>
      {[0, 1, 2, 3].map((n) => (
        <div key={n} className="h-[6.75rem] animate-pulse rounded-2xl bg-white shadow" />
      ))}
    </div>
  );
}

export default async function BankAccounts() {
  const accounts = (await getTrackedAccountsWithBalances()).sort((a, b) => accountOrder(a) - accountOrder(b));

  if (accounts.length === 0) {
    return (
      <p className="mt-5 rounded-2xl bg-white p-4 text-sm shadow">
        No bank accounts yet.{" "}
        <Link href="/settings/bank-feed" className="font-bold underline">
          Connect one
        </Link>
      </p>
    );
  }

  return (
    <div className={GRID}>
      {accounts.map((account) => (
        <AccountCard key={account.id} account={account} />
      ))}
    </div>
  );
}

function AccountCard({ account }: { account: TrackedAccountBalance }) {
  const check = bankCheck(account);
  const asOf =
    account.liveBalanceAsOf &&
    new Date(account.liveBalanceAsOf).toLocaleString("en-US", {
      timeZone: "America/Phoenix",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <Link href={`/reconciliation/${account.id}`} className={`block bg-white px-4 py-3 shadow ${CARD.replace("rounded-xl", "rounded-2xl")}`}>
      <p className="truncate text-sm font-bold" title={account.institutionName ?? undefined}>
        {accountTitle(account.name)}
        {account.mask && <span className="font-normal text-[#6b705c]"> {account.mask}</span>}
      </p>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="text-xl font-bold tabular-nums">
          {account.liveBalance === null ? "-" : formatCurrency(account.liveBalance)}
          {(account.isLoan || account.isCreditCard) && <span className="ml-1 text-xs font-normal text-[#6b705c]">owed</span>}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TONE[check.tone]}`}>{check.label}</span>
      </div>

      <p className="mt-1 truncate text-xs text-[#6b705c]">
        {account.reviewCount > 0 && <span className="font-bold text-[#9c7a20]">{account.reviewCount} to review · </span>}
        {account.notCounted.ids.length > 0 && `${formatCurrency(account.notCounted.total)} pending · `}
        {asOf ? `bank as of ${asOf}` : "not synced yet"}
      </p>
    </Link>
  );
}
