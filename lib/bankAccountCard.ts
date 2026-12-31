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

export type BankCheck = { label: string; tone: "good" | "off" | "none" };

export function bankCheck(account: { startingBalance: number | null; difference: number | null }): BankCheck {
  if (account.startingBalance === null) return { label: "Set starting balance", tone: "off" };
  if (account.difference === null) return { label: "Not checked", tone: "none" };
  if (Math.abs(account.difference) < 1) return { label: "Balanced", tone: "good" };
  return { label: `Off by ${formatCurrencyPrecise(Math.abs(account.difference))}`, tone: "off" };
}
