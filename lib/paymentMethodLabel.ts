// Wording for a saved autopay payment method, which is a card or a bank
// account (ACH debit). For a bank account, customer_payment_methods keeps
// the bank name in card_brand and the last four in card_last4, so the same
// two fields describe either kind. Pure (no database) so it can be tested
// and used from both server and client code.

export type SavedMethodType = "card" | "us_bank_account";

export function normalizeMethodType(value: string | null | undefined): SavedMethodType {
  return value === "us_bank_account" ? "us_bank_account" : "card";
}

export function isBankMethod(type: string | null | undefined): boolean {
  return normalizeMethodType(type) === "us_bank_account";
}

export function methodNoun(type: string | null | undefined): "card" | "bank account" {
  return isBankMethod(type) ? "bank account" : "card";
}

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// "card ending in 4242" / "bank account ending in 6789"; without digits,
// "card on file" / "bank account on file".
export function methodPhrase(type: string | null | undefined, last4: string | null | undefined): string {
  const noun = methodNoun(type);
  return last4 ? `${noun} ending in ${last4}` : `${noun} on file`;
}

// "Visa ending in 4242" / "Chase bank account ending in 6789". Falls back
// to "Card" / "Bank account" when the brand or bank name is not known.
export function methodLabel(
  type: string | null | undefined,
  brand: string | null | undefined,
  last4: string | null | undefined
): string {
  const ending = last4 ? ` ending in ${last4}` : "";

  if (isBankMethod(type)) {
    const bank = brand?.trim();
    return `${bank ? `${bank} bank account` : "Bank account"}${ending}`;
  }

  return `${brand?.trim() ? titleCase(brand.trim()) : "Card"}${ending}`;
}
