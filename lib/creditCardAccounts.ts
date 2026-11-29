// Credit card accounts in Reconciliation. The bank reports a card balance
// as the amount OWED (a positive number), and a purchase raises it. The
// stored starting balance and the checking-style math (start minus charges)
// go the other way, which showed the in-app balance as the negative of the
// bank's. For cards the app now shows and takes the amount owed, so
// purchases add to it and payments lower it, matching the bank and statement.
// The number kept in the database is unchanged (still the old sign), so
// nothing needs migrating: these helpers just flip it on the way in and out.
import { isLoanAccount, type LoanAccountInfo } from "@/lib/loanPayments";

export function isCreditCardAccount(account: LoanAccountInfo): boolean {
  if (isLoanAccount(account)) return false;
  const text = `${account.subtype ?? ""} ${account.name ?? ""}`.toLowerCase();
  return /\bcredit\b/.test(text);
}

// Stored starting balance <-> amount owed shown to the person. Flipping is
// its own inverse. Adds 0 to avoid showing "-0".
export function flipForCard(value: number): number {
  return -value + 0;
}
