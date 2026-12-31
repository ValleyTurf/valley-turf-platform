// Pages customers open from a link we sent them, with no sign-in: the
// unguessable token in the address is what lets them in. proxy.ts sends
// everything not listed here to the staff login, so a page missing from
// this list is broken for customers and looks fine to us. (That is what
// happened to /rate, the stars on invoice emails, until 2026-12-31.)
// customerLinks.test.ts fails if a new app/<page>/[token] isn't listed.
export const CUSTOMER_LINK_PREFIXES = [
  "/r/", // referral and flyer links
  "/q/", // quotes
  "/pay/", // invoices
  "/autopay/", // saving a card or bank account
  "/tip/", // tips
  "/rate/", // stars on the invoice email
  "/confirm/", // visit reminders
  "/unsubscribe/", // campaign emails
];

export function isCustomerLink(pathname: string): boolean {
  return CUSTOMER_LINK_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
