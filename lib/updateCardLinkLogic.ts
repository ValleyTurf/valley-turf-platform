// The "update your card" message sent from the customer page when a
// saved card or bank account stops working (Ryan, 2026-12-17: Darcy
// Wearing's card declined and there was no way to send her the link,
// since the autopay link button only showed for customers with nothing
// saved). Pure so it can be tested.

import { greetingFor } from "@/lib/greeting";

export function updateCardMessage(params: {
  name: string | null;
  methodLabel: string | null;
  link: string;
  businessName: string;
  businessPhone: string | null;
}): { subject: string; text: string } {
  const method = params.methodLabel ? `the ${params.methodLabel} we have on file` : "the payment method we have on file";
  const call = params.businessPhone ? ` Questions? Call or text ${params.businessPhone}.` : "";

  return {
    subject: `Please update your payment method - ${params.businessName}`,
    text:
      `${greetingFor(params.name)} ${method} for your ${params.businessName} autopay didn't go through. ` +
      `You can update your card or add a bank account here: ${params.link} ` +
      `Any unpaid invoice will be paid once it's saved.${call} Thank you!`,
  };
}

// Sent automatically when an autopay charge fails (card declined, or a
// bank debit returned). Names the invoice and amount so the customer
// knows what it's about.
export function failedPaymentMessage(params: {
  name: string | null;
  kind: "card" | "bank";
  methodLabel: string | null;
  invoiceNumber: string;
  amount: number;
  link: string;
  businessName: string;
  businessPhone: string | null;
}): { subject: string; text: string } {
  const amount = `$${params.amount.toFixed(2)}`;
  const method = params.methodLabel ? `your ${params.methodLabel}` : params.kind === "bank" ? "your bank account" : "your card";
  const what =
    params.kind === "bank"
      ? `your bank returned the autopay payment from ${method} for invoice ${params.invoiceNumber} (${amount})`
      : `the autopay charge to ${method} for invoice ${params.invoiceNumber} (${amount}) didn't go through`;
  const call = params.businessPhone ? ` Questions? Call or text ${params.businessPhone}.` : "";

  return {
    subject: `Payment didn't go through - ${params.businessName}`,
    text:
      `${greetingFor(params.name)} ${what}. ` +
      `You can update your card or add a bank account here: ${params.link} ` +
      `Once it's saved, the invoice will be paid automatically.${call} Thank you!`,
  };
}

// Texts only go out 8am-8pm Phoenix time; outside that, email only.
export function isTextingHour(phoenixHour: number): boolean {
  return phoenixHour >= 8 && phoenixHour < 20;
}
