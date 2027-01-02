// Monthly invoices for customers who pay one flat price a month however many
// visits they get, like the HOAs (Ryan, 2027-01-02). Pure, so it's tested;
// the work is in lib/monthlyInvoices.ts.
import { communityInvoiceTitle } from "@/lib/invoiceSubject";

export type MonthlyMode = "hold" | "send";
export const isMonthlyMode = (value: unknown): value is MonthlyMode => value === "hold" || value === "send";

// A month missed on the 1st is made up to this day; after that it's left for a
// person, not sent weeks late out of the blue.
export const LAST_DAY = 5;

// Days past due an unpaid one is asked about, by email. Then it stops: a
// property manager isn't emailed every day like everyone else (Ryan, 2027-01-02).
export const MONTHLY_REMINDER_DAYS = [2, 5];

// Plans with at least one visit every month.
const MONTHLY_OR_MORE = new Set(["weekly", "biweekly", "monthly"]);
export const canBillMonthly = (frequency: string | null | undefined): boolean => MONTHLY_OR_MORE.has(frequency ?? "");

export const monthOf = (day: string): string => day.slice(0, 7);
export const inWindow = (today: string): boolean => Number(today.slice(8, 10)) <= LAST_DAY;

export function firstOfNextMonth(today: string): string {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

export function monthlyTitle(name: string | null, today: string): string {
  return (
    communityInvoiceTitle(name, today) ??
    `${new Date(`${today.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })} Invoice`
  );
}

// What to do for one customer, given the invoices already made for them this
// month. The same amount means a person already billed it. Any other invoice
// might include it, so nothing goes out without someone looking.
export function monthlyStep(
  mode: MonthlyMode,
  total: number,
  thisMonth: { id: string; total: number }[]
): { do: "skip"; invoiceId: string } | { do: "make"; send: boolean } {
  const same = thisMonth.find((invoice) => Math.abs(invoice.total - total) < 0.01);
  if (same) return { do: "skip", invoiceId: same.id };
  return { do: "make", send: mode === "send" && thisMonth.length === 0 };
}
