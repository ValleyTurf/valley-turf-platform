// Wording for the messages a customer gets after accepting a quote and once
// their visit is booked (Ryan, 2026-12-31). Pure, so it's all in one place.
import { formatCurrency } from "@/lib/format";
import { hasSetTime } from "@/lib/visitTime";

export type Message = { text: string; subject: string; email: string };

type Business = { name: string; ownerFirstName: string };
type Plan = { label: string; price: number };

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || "there";

export function quoteAcceptedMessage(input: {
  name: string | null;
  business: Business;
  service: string;
  price: number | null;
  plan: Plan | null;
  quoteUrl: string;
}): Message {
  const { business, plan } = input;
  const hi = firstName(input.name);
  const job = input.price === null ? input.service : `${input.service}, ${formatCurrency(input.price)}`;
  const after = plan ? `${plan.label}, ${formatCurrency(plan.price)} a visit` : null;
  const next = `We'll reach out to schedule your ${plan ? "first " : ""}visit.`;
  return {
    text: `Hi ${hi}, thank you for choosing ${business.name}! Here's what you accepted: ${job}.${after ? ` After that: ${after}.` : ""} ${next} Questions? Just reply to this text.`,
    subject: "Your quote is accepted",
    email: [
      `Hi ${hi},`,
      `Thank you for choosing ${business.name}! Here's what you accepted:`,
      after ? `First visit: ${job}\nAfter that: ${after}` : job,
      `${next} If you have any questions, just reply to this email.`,
      `See your quote any time: ${input.quoteUrl}`,
      `Thank you,\n${business.ownerFirstName}\n${business.name}`,
    ].join("\n\n"),
  };
}

// Picked after the quote was already accepted.
export function planAddedMessage(input: { name: string | null; business: Business; plan: Plan }): Message {
  const { business, plan } = input;
  const hi = firstName(input.name);
  const what = `${plan.label}, ${formatCurrency(plan.price)} a visit, starting after your first visit`;
  return {
    text: `Hi ${hi}, your plan with ${business.name} is added: ${what}. We'll set the dates with you. Questions? Just reply to this text.`,
    subject: "Your plan is added",
    email: [
      `Hi ${hi},`,
      `Your plan with ${business.name} is added: ${what}.`,
      "We'll set the dates with you. If you have any questions, just reply to this email.",
      `Thank you,\n${business.ownerFirstName}\n${business.name}`,
    ].join("\n\n"),
  };
}

// The first reminder goes out 4 days ahead, so a confirmation is only
// useful before that.
export const CONFIRM_WHEN_MORE_THAN_DAYS = 4;

export function daysUntil(visitDay: string, today: string): number {
  return Math.round((Date.parse(visitDay) - Date.parse(today)) / 86_400_000);
}

// "Tuesday, Jan 12 at 9:00 AM", or just the day when no time is set.
export function bookingDateLabel(startAt: string): string {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", ...options }).format(new Date(startAt)).replace(/\u202f/g, " ");
  const day = format({ weekday: "long", month: "short", day: "numeric" });
  return hasSetTime(startAt) ? `${day} at ${format({ hour: "numeric", minute: "2-digit" })}` : day;
}

export function bookingMessage(input: {
  name: string | null;
  business: Business;
  dateLabel: string;
  // They were already sent a confirmation for a different date.
  moved: boolean;
}): Message {
  const { business, dateLabel, moved } = input;
  const hi = firstName(input.name);
  const booked = moved
    ? `your turf cleaning with ${business.name} has moved to ${dateLabel}`
    : `you're booked! ${business.name} will be out to clean your turf on ${dateLabel}`;
  const reminder = "We'll send you a reminder a few days before.";
  return {
    text: `Hi ${hi}, ${booked}. ${reminder} Need a different day? Just reply to this text.`,
    subject: moved ? "Your turf cleaning has moved" : "Your turf cleaning is booked",
    email: [
      `Hi ${hi},`,
      `${booked.charAt(0).toUpperCase()}${booked.slice(1)}.`,
      `${reminder} Need a different day? Just reply to this email.`,
      `Thank you,\n${business.ownerFirstName}\n${business.name}`,
    ].join("\n\n"),
  };
}
