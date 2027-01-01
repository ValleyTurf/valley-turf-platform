// Puts invoices and the payments on them into one list, a line per invoice
// (Ryan, 2027-01-01: "don't they have the same information?"). Pure, so it
// can be tested; lib/moneyList.ts does the reading.
import type { TransactionRow } from "@/lib/transactionFormatting";

export type ListInvoice = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  invoice_number: string | null;
  customer_name: string | null;
  subject: string | null;
  status: string | null;
  issue_date: string | null;
  due_date: string | null;
  total: number | string | null;
};

export type LineState = "overdue" | "unpaid" | "draft" | "paid" | "other";

export type MoneyLine = {
  id: string;
  clientId: string | null;
  name: string;
  number: string | null;
  work: string;
  sent: string | null;
  state: LineState;
  // What to call it when it's neither owed, a draft nor paid (Void, Bad Debt).
  stateLabel: string;
  owed: number;
  due: string | null;
  invoiceTotal: number | null;
  // Money, for payments in the dates shown.
  paidOn: string | null;
  paidWith: string[];
  refunds: { day: string | null; amount: number }[];
  payments: number;
  tip: number;
  fee: number;
  collected: number;
  bank: { payoutId: string; day: string }[];
  onTheWay: boolean;
};

export const LIST_SORTS = ["name", "sent", "paid", "invoice", "tip", "fee", "collected"] as const;
export type ListSort = (typeof LIST_SORTS)[number];

// "Katie Ray - Full - Monthly" on Katie Ray's own line is just "Full, Monthly".
export function workOn(subject: string | null, name: string): string {
  const text = (subject ?? "").trim();
  const own = text.toLowerCase().startsWith(name.toLowerCase()) ? text.slice(name.length).replace(/^\s*[-\u2013\u2014:,]\s*/, "") : text;
  return own.replace(/\s+[-\u2013\u2014]\s+/g, ", ");
}

const words = (status: string | null) =>
  (status ?? "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Unknown";
const cents = (value: number) => Math.round(value * 100) / 100;

// Most payments reach the bank in two or three working days. After this many
// days without one, "On the way" would be a guess.
const ON_THE_WAY_DAYS = 10;

export function buildMoneyLines(input: {
  invoices: ListInvoice[];
  payments: TransactionRow[];
  owed: Map<string, number>;
  today: string;
}): MoneyLine[] {
  const invoices = new Map(input.invoices.map((invoice) => [invoice.jobber_invoice_id, invoice]));
  const groups = new Map<string, TransactionRow[]>(input.invoices.map((invoice) => [invoice.jobber_invoice_id, []]));
  for (const row of input.payments) {
    const key = row.invoiceId ?? row.id;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  return Array.from(groups, ([id, rows]) => {
    const invoice = invoices.get(id);
    const name = rows[0]?.clientName ?? invoice?.customer_name ?? "Unknown customer";
    const owed = input.owed.get(id) ?? 0;
    const status = (invoice?.status ?? "").toLowerCase();
    const due = invoice?.due_date?.slice(0, 10) ?? null;
    const state: LineState =
      owed > 0
        ? due && due < input.today
          ? "overdue"
          : "unpaid"
        : status === "draft"
          ? "draft"
          : rows.length > 0 || status.includes("paid")
            ? "paid"
            : "other";

    const came = rows.filter((row) => row.amount >= 0);
    // A tip left later doesn't change how the invoice itself was paid.
    const main = came.filter((row) => row.tip < row.amount);
    const latest = (main.length ? main : came)
      .map((row) => row.date ?? "")
      .sort()
      .at(-1);
    const bank = came.flatMap((row) => (row.bank ? [row.bank] : []));

    return {
      id,
      clientId: rows[0]?.clientId ?? invoice?.jobber_client_id ?? null,
      name,
      number: invoice?.invoice_number ?? rows[0]?.invoiceNumber ?? null,
      work: workOn(invoice?.subject ?? null, invoice?.customer_name ?? name),
      sent: state === "draft" ? null : (invoice?.issue_date ?? null),
      state,
      stateLabel: state === "other" ? words(invoice?.status ?? null) : { overdue: "Overdue", unpaid: "Unpaid", draft: "Draft", paid: "Paid" }[state],
      owed,
      due,
      invoiceTotal: invoice ? Number(invoice.total ?? 0) : null,
      paidOn: latest || null,
      paidWith: Array.from(new Set((main.length ? main : came).map((row) => row.method))),
      refunds: rows.filter((row) => row.amount < 0).map((row) => ({ day: row.date, amount: -row.amount })),
      payments: came.length,
      tip: cents(rows.reduce((total, row) => total + row.tip, 0)),
      fee: cents(rows.reduce((total, row) => total + row.fee, 0)),
      collected: cents(rows.reduce((total, row) => total + row.amount, 0)),
      bank: Array.from(new Map(bank.map((deposit) => [deposit.payoutId, deposit])).values()).sort((a, b) => a.day.localeCompare(b.day)),
      onTheWay: came.some(
        (row) => row.bank === null && row.date !== null && Date.parse(input.today) - Date.parse(row.date) <= ON_THE_WAY_DAYS * 86_400_000,
      ),
    };
  });
}

const OPEN_FIRST: Record<LineState, number> = { overdue: 0, unpaid: 1, draft: 2, paid: 3, other: 3 };

// Left alone, anything still owed or not sent comes first, then the newest.
export function sortMoneyLines(lines: MoneyLine[], sort: ListSort | null, direction: "asc" | "desc"): MoneyLine[] {
  const newest = (a: MoneyLine, b: MoneyLine) =>
    (b.paidOn ?? b.sent ?? "").localeCompare(a.paidOn ?? a.sent ?? "") ||
    (b.number ?? "").localeCompare(a.number ?? "", undefined, { numeric: true });
  if (!sort) return [...lines].sort((a, b) => OPEN_FIRST[a.state] - OPEN_FIRST[b.state] || newest(a, b));

  const compare = {
    name: (a: MoneyLine, b: MoneyLine) => a.name.localeCompare(b.name),
    sent: (a: MoneyLine, b: MoneyLine) => (a.sent ?? "").localeCompare(b.sent ?? ""),
    paid: (a: MoneyLine, b: MoneyLine) => (a.paidOn ?? "").localeCompare(b.paidOn ?? ""),
    invoice: (a: MoneyLine, b: MoneyLine) => (a.invoiceTotal ?? 0) - (b.invoiceTotal ?? 0),
    tip: (a: MoneyLine, b: MoneyLine) => a.tip - b.tip,
    fee: (a: MoneyLine, b: MoneyLine) => a.fee - b.fee,
    collected: (a: MoneyLine, b: MoneyLine) => a.collected - b.collected,
  }[sort];
  return [...lines].sort((a, b) => (direction === "asc" ? compare(a, b) : compare(b, a)) || newest(a, b));
}

export function matchesSearch(line: MoneyLine, search: string): boolean {
  const query = search.trim().toLowerCase().replace(/^#/, "");
  return !query || [line.name, line.number ?? "", line.work].some((text) => text.toLowerCase().includes(query));
}
