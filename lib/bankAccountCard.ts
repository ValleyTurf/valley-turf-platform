// Wording for the bank account cards on Expenses. Pure, so it's tested.
import { formatCurrencyPrecise } from "@/lib/format";

// The bank sends "PK CHECKING" and "2ND MORTGAGE FIXED RATE LOAN".
export function accountTitle(name: string | null): string {
  const words = (name ?? "").trim();
  if (!words) return "Account";
  if (words !== words.toUpperCase()) return words;
  return words
    .split(/\s+/)
    .map((word) => (word.length <= 2 ? word : /^\d/.test(word) ? word.toLowerCase() : word[0] + word.slice(1).toLowerCase()))
    .join(" ");
}

// Checking, then savings and money market, then cards, then loans (Ryan's
// order, 2026-12-31). Accounts of the same kind stay in name order.
export function accountOrder(account: { name: string | null; isCreditCard: boolean; isLoan: boolean }): number {
  if (account.isLoan) return 3;
  if (account.isCreditCard) return 2;
  return /checking/i.test(account.name ?? "") ? 0 : 1;
}

export type BankCheck = { label: string; tone: "good" | "off" | "none" };

export function bankCheck(account: { startingBalance: number | null; difference: number | null }): BankCheck {
  if (account.startingBalance === null) return { label: "Set starting balance", tone: "off" };
  if (account.difference === null) return { label: "Not checked", tone: "none" };
  if (Math.abs(account.difference) < 1) return { label: "Balanced", tone: "good" };
  return { label: `Off by ${formatCurrencyPrecise(Math.abs(account.difference))}`, tone: "off" };
}
