// Wording for the everyday customer messages (Ryan reviewed each one,
// 2026-12-31). The text and the email say the same thing, so both are
// written here. Pure, so it's all in one place and tested. Plain
// punctuation on purpose: one curly quote or long dash makes a text cost
// more than twice as much to send.
import { greetingFor } from "@/lib/greeting";

const money = (amount: number) => `$${amount.toFixed(2)}`;

export function invoiceText(input: {
  name: string | null;
  business: string;
  total: number;
  payUrl: string;
  autopayUrl?: string | null;
  // Already on autopay with a later charge date: says when instead.
  scheduledChargeNote?: string | null;
}): string {
  const after = input.scheduledChargeNote
    ? ` ${input.scheduledChargeNote}`
    : input.autopayUrl
      ? ` Want future ones paid automatically? Set up autopay: ${input.autopayUrl}`
      : "";
  return `${greetingFor(input.name)} this is ${input.business}. Your invoice for ${money(input.total)} is ready: ${input.payUrl} Thank you!${after}`;
}

// Friendly the first few days, plainer after that. An invoice Ryan asked to
// chase before its due date gets the plainer one: "was due" isn't true yet.
export function isFirstOverdueNotice(daysAfter: number): boolean {
  return daysAfter >= 1 && daysAfter < 5;
}

export type OverdueWording = { text: string; subject: string; intro: string; closing: string };

export function overdueWording(input: {
  name: string | null;
  business: string;
  invoiceNumber: string;
  total: number;
  // "Dec 26, 2026"
  dueDateLabel: string;
  payUrl: string;
  daysAfter: number;
  // "February 2027 Invoice - Lehi Cove", so someone who looks after several
  // communities can tell which one it is.
  title?: string | null;
}): OverdueWording {
  const hi = greetingFor(input.name);
  const invoice = `invoice ${input.invoiceNumber} for ${money(input.total)}`;

  if (isFirstOverdueNotice(input.daysAfter)) {
    const due = input.dueDateLabel.replace(/, \d{4}$/, "");
    const reminder = `a quick reminder from ${input.business} that ${invoice} was due ${due}.`;
    return {
      text: `${hi} ${reminder} You can pay here: ${input.payUrl} Already paid? Just let us know.`,
      subject: input.title
        ? `Reminder: ${input.title} (${input.invoiceNumber})`
        : `A reminder about invoice ${input.invoiceNumber} from ${input.business}`,
      intro: `This is ${reminder}`,
      closing: "Already paid? Just reply and let us know.",
    };
  }

  const unpaid = `I${invoice.slice(1)} is still unpaid.`;
  return {
    text: `${hi} this is ${input.business}. ${unpaid} Please pay here when you can: ${input.payUrl} If something isn't right, reply and we'll sort it out.`,
    subject: input.title
      ? `Still unpaid: ${input.title} (${input.invoiceNumber})`
      : `Invoice ${input.invoiceNumber} from ${input.business} is still unpaid`,
    intro: `This is ${input.business}. ${unpaid} Please pay when you can.`,
    closing: "If something isn't right, reply and we'll sort it out.",
  };
}

export const BEFORE_WE_ARRIVE = "Before we arrive, please pick up any dog waste and unlock the gate. Thank you!";

export function visitReminderText(input: {
  name: string | null;
  business: string;
  dateLabel: string;
  confirmUrl: string;
}): string {
  return `${greetingFor(input.name)} your turf cleaning with ${input.business} is ${input.dateLabel}. Please confirm here: ${input.confirmUrl} Need a different day? Just reply. ${BEFORE_WE_ARRIVE}`;
}

// One line for the text and the email.
export function autopayReceiptLine(input: {
  total: number;
  invoiceNumber: string;
  last4: string | null;
  bank: boolean;
}): string {
  const ending = input.last4 ? ` ending in ${input.last4}` : "";
  return input.bank
    ? `Your ${money(input.total)} automatic payment for invoice ${input.invoiceNumber} has started from your bank account${ending}. Bank payments usually take 3 to 5 business days to clear.`
    : `Your ${money(input.total)} turf cleaning was paid automatically with your card${ending} (invoice ${input.invoiceNumber}).`;
}

export function autopayReceiptText(input: {
  name: string | null;
  total: number;
  invoiceNumber: string;
  last4: string | null;
  bank: boolean;
  tipUrl?: string | null;
}): string {
  const tip = input.tipUrl ? ` Want to thank your crew? Leave a tip: ${input.tipUrl}` : "";
  return `${greetingFor(input.name)} thank you! ${autopayReceiptLine(input)}${tip}`;
}

export type QuoteReminderWording = { text: string; subject: string; intro: string; closing: string };

export function quoteReminderWording(input: {
  name: string | null;
  business: string;
  quoteUrl: string;
  daysAfter: number;
  // "Jan 30", or null when the quote has no end date.
  goodThrough: string | null;
}): QuoteReminderWording {
  const hi = greetingFor(input.name);

  if (input.daysAfter < 4) {
    return {
      text: `${hi} this is ${input.business}. Did you get a chance to look at your quote? ${input.quoteUrl} Any questions, just reply.`,
      subject: `Your quote from ${input.business}`,
      intro: `This is ${input.business}. Did you get a chance to look at your quote?`,
      closing: "Any questions, just reply.",
    };
  }

  const good = `our turf cleaning quote from ${input.business} is still good${input.goodThrough ? ` through ${input.goodThrough}` : ""}`;
  return {
    text: `${hi} y${good}: ${input.quoteUrl} If now isn't the right time, you can tell us there too.`,
    subject: input.goodThrough
      ? `Your quote from ${input.business} is good through ${input.goodThrough}`
      : `Your quote from ${input.business} is still good`,
    intro: `Y${good}.`,
    closing: "If now isn't the right time, you can tell us there too.",
  };
}

// Asking for a Google review (lib/reviewAsks.ts). Ryan's own words.
export function reviewAskMessage(input: { name: string | null; business: string; owner: string; url: string }): string {
  return `${greetingFor(input.name)} this is ${input.owner} with ${input.business}. Thanks again for your business! If you have a minute, we'd love a Google review: ${input.url}`;
}
