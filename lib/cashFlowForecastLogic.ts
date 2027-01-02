// Pure math for the 9-week cash flow forecast (no database, no network),
// so every assumption is in one readable, tested place. The loader that
// feeds it real numbers is lib/cashFlowForecast.ts.
//
// How it works, in plain words:
//  * Start with the cash in the bank today.
//  * Money in, part 1: invoices already sent but unpaid. Each is expected
//    around its due date; the further past due, the later and less likely.
//    Very old ones (60+ days past due) are left out and shown separately.
//  * Money in, part 2: work not billed yet. Recurring visits count on the day
//    they're scheduled; the monthly estimate for one-off work is spread
//    across the days. Both are collected a typical number of days later.
//  * Money out: what the business usually costs in a week (average of recent
//    weeks), and the regular loan payment.
//
// Two lines are produced: "conservative" (unpaid invoices + recurring
// customers only) and "expected" (also counts the estimate for one-off
// and seasonal jobs).

export const HORIZON_WEEKS = 9;
// Typical days from finishing a visit to cash landing in the account. Most
// people pay within a day and Stripe takes about 4 (October to December 2026).
export const DEFAULT_COLLECTION_LAG_DAYS = 5;
// What he has to pay on the loan each month (Ryan, 2027-01-01). He often pays
// more; the extra is his choice, so it isn't in the forecast.
export const REGULAR_LOAN_PAYMENT = 2253.33;
// Days past due after which an invoice is treated as unlikely to be paid
// in this window and left out of the forecast.
export const AT_RISK_DAYS_PAST_DUE = 60;

export type OpenInvoice = {
  amount: number;
  dueDate: string | null; // YYYY-MM-DD
  issueDate: string | null; // YYYY-MM-DD
};

export type ForecastMonthInput = {
  month: string; // "YYYY-MM"
  oneOff: number;
};

export type ForecastWeek = {
  index: number;
  startDate: string;
  invoicesIn: number;
  recurringIn: number;
  oneOffIn: number;
  costsOut: number;
  loanOut: number;
  conservativeEnd: number | null;
  expectedEnd: number | null;
};

export type ForecastResult = {
  weeks: ForecastWeek[];
  atRiskInvoices: number;
  atRiskAmount: number;
  lowWeek: ForecastWeek | null;
};

function parseDay(day: string): number {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: string, n: number): string {
  return new Date(parseDay(day) + n * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to) - parseDay(from)) / 86_400_000);
}

function daysInMonth(day: string): number {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// Which week (0-based) a day offset from today falls in. Today (offset 0)
// counts with week 1.
export function weekOfOffset(offset: number): number {
  return Math.max(0, Math.floor((offset - 1) / 7));
}

export type Collection =
  | { atRisk: false; offset: number; probability: number }
  | { atRisk: true };

export function planInvoiceCollection(invoice: OpenInvoice, today: string): Collection {
  const due = invoice.dueDate ?? (invoice.issueDate ? addDays(invoice.issueDate, 14) : today);
  const pastDue = daysBetween(due, today);

  if (pastDue > AT_RISK_DAYS_PAST_DUE) return { atRisk: true };
  if (pastDue <= 0) {
    return { atRisk: false, offset: Math.max(1, -pastDue + 2), probability: 0.95 };
  }
  if (pastDue <= 30) return { atRisk: false, offset: 10, probability: 0.8 };

  return { atRisk: false, offset: 21, probability: 0.5 };
}

export function buildCashFlowForecast(input: {
  today: string;
  startingCash: number | null;
  openInvoices: OpenInvoice[];
  months: ForecastMonthInput[];
  recurringDays: { day: string; amount: number }[];
  weeklyCosts: number;
  weeklyLoan?: number;
  collectionLagDays?: number;
  weeks?: number;
}): ForecastResult {
  const weekCount = input.weeks ?? HORIZON_WEEKS;
  const horizonDays = weekCount * 7;
  const loan = input.weeklyLoan ?? 0;
  const lag = input.collectionLagDays ?? DEFAULT_COLLECTION_LAG_DAYS;

  const invoicesIn = new Array<number>(weekCount).fill(0);
  const recurringIn = new Array<number>(weekCount).fill(0);
  const oneOffIn = new Array<number>(weekCount).fill(0);

  let atRiskInvoices = 0;
  let atRiskAmount = 0;

  for (const invoice of input.openInvoices) {
    if (!(invoice.amount > 0)) continue;

    const plan = planInvoiceCollection(invoice, input.today);

    if (plan.atRisk) {
      atRiskInvoices += 1;
      atRiskAmount += invoice.amount;
      continue;
    }

    const week = weekOfOffset(plan.offset);
    if (week < weekCount) invoicesIn[week] += invoice.amount * plan.probability;
  }

  const monthByKey = new Map(input.months.map((m) => [m.month.slice(0, 7), m]));

  for (let offset = 0; offset < horizonDays; offset += 1) {
    const cashOffset = offset + lag;
    if (cashOffset > horizonDays) continue;

    const billedDay = addDays(input.today, offset);
    const month = monthByKey.get(billedDay.slice(0, 7));
    if (!month) continue;

    const dim = daysInMonth(billedDay);
    const week = weekOfOffset(cashOffset);
    if (week >= weekCount) continue;

    oneOffIn[week] += month.oneOff / dim;
  }

  for (const { day, amount } of input.recurringDays) {
    const offset = daysBetween(input.today, day);
    if (offset < 0 || offset + lag > horizonDays) continue;
    const week = weekOfOffset(offset + lag);
    if (week < weekCount) recurringIn[week] += amount;
  }

  const weeks: ForecastWeek[] = [];
  let conservative = input.startingCash;
  let expected = input.startingCash;

  for (let i = 0; i < weekCount; i += 1) {
    const baseIn = invoicesIn[i] + recurringIn[i];

    if (conservative !== null && expected !== null) {
      conservative += baseIn - input.weeklyCosts - loan;
      expected += baseIn + oneOffIn[i] - input.weeklyCosts - loan;
    }

    weeks.push({
      index: i,
      startDate: addDays(input.today, i * 7 + 1),
      invoicesIn: round(invoicesIn[i]),
      recurringIn: round(recurringIn[i]),
      oneOffIn: round(oneOffIn[i]),
      costsOut: round(input.weeklyCosts),
      loanOut: round(loan),
      conservativeEnd: conservative === null ? null : round(conservative),
      expectedEnd: expected === null ? null : round(expected),
    });
  }

  let lowWeek: ForecastWeek | null = null;

  for (const week of weeks) {
    if (week.expectedEnd === null) continue;
    if (lowWeek === null || week.expectedEnd < (lowWeek.expectedEnd ?? Infinity)) {
      lowWeek = week;
    }
  }

  return { weeks, atRiskInvoices, atRiskAmount: round(atRiskAmount), lowWeek };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export type SpendingRow = { amount: number; ledgerType: string | null; isLoanInterest: boolean };

// What the business costs in an average week, refunds taken off. Left out:
//  * money that only moved (paying off the card, transfers, loan payments):
//    what was bought on the card is already its own row;
//  * loan interest, which is part of the loan payment.
// Both were counted twice before 2027-01-01.
export function averageWeeklyCosts(rows: SpendingRow[], windowDays: number): number {
  const total = rows.filter((row) => !row.ledgerType && !row.isLoanInterest).reduce((sum, row) => sum + row.amount, 0);
  return windowDays > 0 ? (Math.max(0, total) / windowDays) * 7 : 0;
}
