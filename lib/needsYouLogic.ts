// "Needs You" on the Dashboard: one line for each kind of thing waiting on the
// business, and only the kinds that have something in them (Ryan,
// 2027-01-02). Pure, so it's tested; the reading is in lib/needsYou.ts.
import { formatCurrency } from "@/lib/format";
import { formatWaiting } from "@/lib/needsReplyLogic";
import { shortDay } from "@/lib/shortDay";

export type NeedLine = { text: string; value?: string; href?: string };
export type Need = {
  key: string;
  count: number;
  tone: "red" | "gold" | "plain";
  title: string;
  sub: string;
  action: string;
  href: string;
  lines: NeedLine[];
};

type Visit = { name: string; service: string; day: string };
export type NeedsInput = {
  today: string;
  now: Date;
  disputes: { name: string; amount: number; reason: string; answerBy: string | null; url: string }[];
  replies: { clientId: string; name: string; since: string }[];
  // Messages written for later that didn't go (lib/scheduledMessages.ts).
  onHold: { clientId: string; name: string; why: string }[];
  leads: { name: string; status: string }[];
  // Largest first.
  unpaid: { name: string; clientId: string | null; amount: number; due: string | null }[];
  // Monthly invoices made on the 1st, waiting for someone to press Send.
  toSend: { clientId: string; name: string; amount: number }[];
  toInvoice: Visit[];
  noCosts: Visit[];
  notDone: Visit[];
  tasks: { text: string; due: string | null }[];
};

const SHOWN = 8;
const s = (count: number) => (count === 1 ? "" : "s");

function names(list: string[]): string {
  const unique = [...new Set(list)];
  return unique.length > 4 ? `${unique.slice(0, 3).join(", ")} and ${unique.length - 3} more` : unique.join(", ");
}

const person = (id: string | null) => (id ? `/customers/${encodeURIComponent(id)}` : undefined);

const billing = (id: string) => `/customers/${encodeURIComponent(id)}?tab=billing`;

export function buildNeeds(input: NeedsInput): Need[] {
  const { today, now } = input;
  const day = (date: string) => shortDay(date, today);
  const visits = (list: Visit[], href: (visit: Visit) => string | undefined = () => undefined): NeedLine[] =>
    list.map((visit) => ({ text: `${visit.name}, ${visit.service}`, value: day(visit.day), href: href(visit) }));
  const span = (list: Visit[]) => {
    const days = list.map((visit) => visit.day).sort();
    const [first, last] = [day(days[0]), day(days[days.length - 1])];
    return first === last ? first : `${first} to ${last}`;
  };
  const overdue = input.unpaid.filter((invoice) => invoice.due && invoice.due.slice(0, 10) < today);
  const due = input.tasks.filter((task) => task.due && task.due <= today);
  const undated = input.tasks.filter((task) => !task.due);

  const needs: (Need | false)[] = [
    // One line each: there's a deadline on every one.
    ...input.disputes.map((dispute, i) => ({
      key: `dispute-${i}`,
      count: 1,
      tone: "red" as const,
      title: `${dispute.name} disputed ${formatCurrency(dispute.amount)}`,
      sub: dispute.answerBy ? `Answer by ${day(dispute.answerBy)} or they win` : dispute.reason,
      action: "Answer",
      href: dispute.url,
      lines: [{ text: dispute.reason }],
    })),
    input.replies.length > 0 && {
      key: "replies",
      count: input.replies.length,
      tone: "gold",
      title: `${input.replies.length === 1 ? "Person" : "People"} waiting on a reply`,
      sub: names(input.replies.map((reply) => reply.name)),
      action: "Reply",
      href: "/messages?view=needs-reply",
      lines: input.replies.map((reply) => ({
        text: reply.name,
        value: formatWaiting(reply.since, now),
        href: `/messages/${encodeURIComponent(reply.clientId)}`,
      })),
    },
    input.onHold.length > 0 && {
      key: "on-hold",
      count: input.onHold.length,
      tone: "gold",
      title: `Message${s(input.onHold.length)} on hold`,
      sub: names(input.onHold.map((message) => message.name)),
      action: "Open",
      href: "/messages?view=later",
      lines: input.onHold.map((message) => ({ text: message.name, value: message.why, href: `/messages/${encodeURIComponent(message.clientId)}` })),
    },
    input.leads.length > 0 && {
      key: "leads",
      count: input.leads.length,
      tone: "gold",
      title: input.leads.length === 1 ? "Lead or quote waiting on you" : "Leads and quotes waiting on you",
      sub: names(input.leads.map((lead) => lead.name)),
      action: "Open",
      href: "/leads",
      lines: input.leads.map((lead) => ({ text: lead.name, value: lead.status, href: "/leads" })),
    },
    overdue.length > 0 && {
      key: "overdue",
      count: overdue.length,
      tone: "red",
      title: `Overdue invoice${s(overdue.length)}, ${formatCurrency(overdue.reduce((sum, invoice) => sum + invoice.amount, 0))}`,
      sub: names(overdue.map((invoice) => invoice.name)),
      action: "Open",
      href: "/invoices?show=overdue",
      lines: overdue.map((invoice) => ({
        text: `${invoice.name}, due ${day(invoice.due!)}`,
        value: formatCurrency(invoice.amount),
        href: person(invoice.clientId),
      })),
    },
    input.toSend.length > 0 && {
      key: "to-send",
      count: input.toSend.length,
      tone: "gold",
      title: `Monthly invoice${s(input.toSend.length)} ready to send, ${formatCurrency(input.toSend.reduce((sum, invoice) => sum + invoice.amount, 0))}`,
      sub: names(input.toSend.map((invoice) => invoice.name)),
      action: "Send",
      href: input.toSend.length === 1 ? billing(input.toSend[0].clientId) : "/invoices?show=draft",
      lines: input.toSend.map((invoice) => ({ text: invoice.name, value: formatCurrency(invoice.amount), href: billing(invoice.clientId) })),
    },
    input.toInvoice.length > 0 && {
      key: "to-invoice",
      count: input.toInvoice.length,
      tone: "gold",
      title: `Finished visit${s(input.toInvoice.length)} to invoice`,
      sub: names(input.toInvoice.map((visit) => visit.name)),
      action: "Invoice",
      href: "/invoices/create",
      lines: visits(input.toInvoice),
    },
    input.noCosts.length > 0 && {
      key: "no-costs",
      count: input.noCosts.length,
      tone: "gold",
      title: `Finished visit${s(input.noCosts.length)} with no costs logged`,
      sub: names(input.noCosts.map((visit) => visit.name)),
      action: "Log",
      href: "/job-costs",
      lines: visits(input.noCosts),
    },
    input.notDone.length > 0 && {
      key: "not-done",
      count: input.notDone.length,
      tone: "gold",
      title: `Past visit${s(input.notDone.length)} never marked done`,
      sub: `${names(input.notDone.map((visit) => visit.name))}, ${span(input.notDone)}`,
      action: "Open",
      href: `/schedule?view=day&date=${input.notDone[0].day}`,
      lines: visits(input.notDone, (visit) => `/schedule?view=day&date=${visit.day}`),
    },
    due.length > 0 && {
      key: "tasks-due",
      count: due.length,
      tone: "gold",
      title: `Task${s(due.length)} due`,
      sub: names(due.map((task) => task.text)),
      action: "Open",
      href: "/tasks",
      lines: due.map((task) => ({ text: task.text, value: task.due! < today ? `since ${day(task.due!)}` : "today" })),
    },
    undated.length > 0 && {
      key: "tasks",
      count: undated.length,
      tone: "plain",
      title: `Task${s(undated.length)} with no date`,
      sub: names(undated.map((task) => task.text)),
      action: "Open",
      href: "/tasks",
      lines: undated.map((task) => ({ text: task.text })),
    },
  ];

  return needs
    .filter((need): need is Need => need !== false)
    .map((need) =>
      need.lines.length > SHOWN
        ? { ...need, lines: [...need.lines.slice(0, SHOWN), { text: `and ${need.lines.length - SHOWN} more`, href: need.href }] }
        : need,
    );
}
