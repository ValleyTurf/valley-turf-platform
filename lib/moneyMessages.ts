// Which messages are about money, for a login that doesn't show prices or
// invoices: those are left out of a conversation (Ryan, 2027-01-02).
const BILLING =
  /\binvoices?\b|\breceipts?\b|\bpayments?\b|\bpaid\b|\bpay\b|\bauto-?pay\b|\bpast due\b|\bbalance\b|\brefund(?:s|ed)?\b|\bcredit card\b|\bcard on file\b|\bcharged?\b|\bvenmo\b|\bzelle\b/i;
const PRICES = /\$\s?\d|\b\d+(?:\.\d\d)? ?(?:dollars|bucks)\b|\bquotes?\b|\bestimates?\b|\bpric(?:e|es|ing)\b/i;

export function isLeftOut(can: (key: "show_billing" | "show_prices") => boolean, ...words: (string | null | undefined)[]): boolean {
  const text = words.filter(Boolean).join(" ");
  // An amount is a price wherever it is.
  return (!can("show_billing") && BILLING.test(text)) || (!can("show_prices") && PRICES.test(text));
}
