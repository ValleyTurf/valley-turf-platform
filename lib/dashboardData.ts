// Everything on the Dashboard except Needs You (lib/needsYou.ts) and the next
// Stripe deposit, which fill in on their own.
import "server-only";
import type { OutstandingInvoiceItem } from "@/app/components/dashboard/DashboardTiles";
import { formatCurrency, toNumber } from "@/lib/format";
import type { OutstandingInvoice } from "@/lib/outstandingInvoices";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { computeDisplayStatus, type QuoteStatus } from "@/lib/quotes";
import { formatTime } from "@/lib/scheduleData";
import { serviceLabel } from "@/lib/serviceLabel";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchVisitOneTimeChargesForVisits, sumOneTimeCharges } from "@/lib/visitCharges";
import { ANY_TIME, hasSetTime } from "@/lib/visitTime";

const WEEK_BAR_MAX_HEIGHT = 84;

export type ComingDay = { day: string; total: number; visits: { id: string; name: string; service: string; when: string }[] };

export type DashboardData = {
  outstandingTotal: number;
  outstandingCount: number;
  outstandingInvoices: OutstandingInvoiceItem[];
  leadsThisMonthCount: number;
  leadsThisWeekCount: number;
  revenueThisMonth: number;
  revenueLastMonthToDate: number;
  newCustomersThisMonth: number;
  scansToday: number;
  scansWeek: number;
  scansMtd: number;
  coming: ComingDay[];
  scheduledMonthTotal: number;
  scheduledMonthCount: number;
  oneOffJobCount: number;
  oneOffTotal: number;
  oneOffPercent: number;
  recurringVisitCount: number;
  recurringTotal: number;
  recurringPercent: number;
  avgJobValueOverall: number;
  avgJobValueOneOff: number;
  avgJobValueRecurring: number;
  weekBars: { label: string; rangeLabel: string; total: number; height: number }[];
  quotesThisWeekCount: number;
  quotesThisMonthCount: number;
  quotesThisMonthValue: number;
  quotesAwaitingResponse: number;
  quoteAcceptanceRate: number | null;
};

function getPhoenixDateParts(date = new Date()) {
  const [year, month, day] = phoenixToday(date).split("-").map(Number);
  return { year, month, day };
}

function getPhoenixStartOfDayUtc(date = new Date()): Date {
  const { year, month, day } = getPhoenixDateParts(date);
  return new Date(Date.UTC(year, month - 1, day, 7, 0, 0, 0));
}

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function fetchLeadsSince(sinceIso: string): Promise<{ created_at: string }[]> {
  const { data, error } = await supabaseServer.from("leads").select("created_at").gte("created_at", sinceIso);
  if (error) throw error;
  return data ?? [];
}

// This-month-to-date vs the same number of days into last month, so a
// snapshot taken on the 5th doesn't compare against a full prior month.
async function fetchMonthlyRevenue(): Promise<{
  thisMonth: number;
  lastMonthToDate: number;
}> {
  const { year, month, day } = getPhoenixDateParts();

  const thisMonthStart = formatDateInput(new Date(Date.UTC(year, month - 1, 1)));
  const today = formatDateInput(new Date(Date.UTC(year, month - 1, day)));
  const lastMonthStart = formatDateInput(new Date(Date.UTC(year, month - 2, 1)));
  const lastMonthSameDay = formatDateInput(new Date(Date.UTC(year, month - 2, day)));

  const [thisMonthResult, lastMonthResult] = await Promise.all([
    supabaseServer
      .from("invoice_financials")
      .select("invoice_total")
      .gte("issue_date", thisMonthStart)
      .lte("issue_date", today),
    supabaseServer
      .from("invoice_financials")
      .select("invoice_total")
      .gte("issue_date", lastMonthStart)
      .lte("issue_date", lastMonthSameDay),
  ]);

  if (thisMonthResult.error) throw thisMonthResult.error;
  if (lastMonthResult.error) throw lastMonthResult.error;

  const sum = (rows: { invoice_total: number | string }[] | null) =>
    (rows ?? []).reduce((total, row) => total + toNumber(row.invoice_total), 0);

  return {
    thisMonth: sum(thisMonthResult.data),
    lastMonthToDate: sum(lastMonthResult.data),
  };
}

// New customers this month -- customer_financials.first_invoice_date
// (their first real payment activity), not customers.created_at. That
// column got mass-backfilled to a single date when it was added and
// only reflects "when this app first synced them," not when they
// actually became a customer, so it's not a reliable "new" signal.
async function fetchNewCustomersThisMonth(): Promise<number> {
  const { year, month, day } = getPhoenixDateParts();
  const monthStart = formatDateInput(new Date(Date.UTC(year, month - 1, 1)));
  const today = formatDateInput(new Date(Date.UTC(year, month - 1, day)));

  const { data, error } = await supabaseServer
    .from("customer_financials")
    .select("jobber_client_id")
    .gte("first_invoice_date", monthStart)
    .lte("first_invoice_date", today);

  if (error) throw error;
  return (data ?? []).length;
}

// ---------------------------------------------------------------------
// Revenue Pipeline / Job Mix / weekly bars all come out of the same
// pass over this month's visits, so it's one query instead of four.
// ---------------------------------------------------------------------
type MonthVisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  customer_name: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string | null;
  price_override: number | string | null;
};

async function fetchMonthVisits(monthStart: Date, monthEnd: Date): Promise<MonthVisitRow[]> {
  const rows: MonthVisitRow[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("jobber_visits")
      .select(
        "jobber_visit_id, jobber_job_id, customer_name, title, visit_status, start_at, price_override"
      )
      .gte("start_at", monthStart.toISOString())
      .lt("start_at", monthEnd.toISOString())
      // Ashlye Carll (Ryan, 2026-09-25): "Scheduled Today" showed $230 for
      // a visit whose job had been archived in Jobber -- it was never
      // going to be invoiced, just an orphaned visit row left behind.
      // Every other page that reads jobber_visits for "what's actually
      // happening" (schedule, my-day, crew-status, customers/[id]) already
      // excludes archived jobs with this exact filter -- see
      // 051_add_job_status_to_visits.sql. This was the one place that
      // still read raw, unfiltered visits. Written as an .or() (not a
      // plain .neq()) so a visit not yet backfilled with a job_status at
      // all isn't silently dropped, and completed_at.not.is.null keeps a
      // one-off job's visit that legitimately finished before Jobber
      // auto-archived the job behind it.
      .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
      .order("start_at", { ascending: true })
      .order("jobber_visit_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as MonthVisitRow[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// jobber_jobs.total is the authoritative price for a job -- deliberately
// NOT lib/jobberJob.ts's fetchJobDetails, which live-calls the Jobber
// API per Jobber-sourced job and would be far too slow across a whole
// month of jobs.
//
// Ryan (2026-09-25), after the by-hand vs. dashboard math didn't match
// on the 3rd: "Hampton Villas has 2 [visits] at $200 so $100 for each
// visit and Lehi [Cove] $500 for 4 visits for $125 each." Confirmed:
// this column is NOT a per-occurrence price for a recurring job -- it's
// the job's period total (what Jobber bills for the whole cycle), and a
// job whose recurrence generates more than one visit within a given
// calendar month (weekly, biweekly, ...) was getting its full total
// counted on EVERY one of those visits instead of its fair share. See
// resolveVisitValue below, where this gets divided by how many of that
// job's visits actually fall in this month.
async function fetchJobTotals(jobIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (jobIds.length === 0) return map;

  for (let i = 0; i < jobIds.length; i += 500) {
    const batch = jobIds.slice(i, i + 500);
    const { data, error } = await supabaseServer
      .from("jobber_jobs")
      .select("jobber_job_id, total")
      .in("jobber_job_id", batch);

    if (error) throw error;

    for (const row of (data ?? []) as { jobber_job_id: string; total: number | string | null }[]) {
      map.set(row.jobber_job_id, toNumber(row.total));
    }
  }

  return map;
}

async function fetchRecurringJobIds(jobIds: string[]): Promise<Set<string>> {
  const set = new Set<string>();
  if (jobIds.length === 0) return set;

  for (let i = 0; i < jobIds.length; i += 500) {
    const batch = jobIds.slice(i, i + 500);
    const { data, error } = await supabaseServer
      .from("job_service_category")
      .select("jobber_job_id")
      .in("jobber_job_id", batch)
      .eq("is_recurring_service", true);

    if (error) throw error;

    for (const row of (data ?? []) as { jobber_job_id: string }[]) {
      set.add(row.jobber_job_id);
    }
  }

  return set;
}

type QuoteRow = {
  status: string;
  price_total: number | string | null;
  expires_at: string | null;
  created_at: string;
};

async function fetchQuotesSince(sinceIso: string): Promise<QuoteRow[]> {
  const { data, error } = await supabaseServer
    .from("quotes")
    .select("status, price_total, expires_at, created_at")
    .gte("created_at", sinceIso);

  if (error) throw error;
  return (data ?? []) as QuoteRow[];
}

async function fetchQuotesAwaitingResponse(): Promise<number> {
  // "Awaiting response" is a current snapshot, not scoped to this month
  // -- a quote sent last month and still unanswered still counts.
  const { data, error } = await supabaseServer
    .from("quotes")
    .select("status, expires_at")
    .eq("status", "sent");

  if (error) throw error;

  const rows = (data ?? []) as { status: string; expires_at: string | null }[];
  return rows.filter(
    (row) => computeDisplayStatus(row.status as QuoteStatus, row.expires_at) === "sent"
  ).length;
}

export async function getDashboardData(unpaid: Promise<OutstandingInvoice[]>): Promise<DashboardData> {
  const todayKey = phoenixToday();
  const phoenixTodayStart = getPhoenixStartOfDayUtc();

  const phoenixWeekStart = new Date(phoenixTodayStart);
  phoenixWeekStart.setUTCDate(phoenixWeekStart.getUTCDate() - 7);

  const { year, month } = getPhoenixDateParts();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const phoenixMonthStart = new Date(Date.UTC(year, month - 1, 1, 7, 0, 0, 0));
  const phoenixMonthEnd = new Date(Date.UTC(year, month, 1, 7, 0, 0, 0));
  // Coming Up runs into next month on the last two days of this one. A plan's
  // price is split across its visits in a month, so all of it has to be read.
  const comingDays = [0, 1, 2].map((ahead) => new Date(Date.parse(todayKey) + ahead * 86_400_000).toISOString().slice(0, 10));
  const readUntil = comingDays[2].slice(0, 7) === todayKey.slice(0, 7) ? phoenixMonthEnd : new Date(Date.UTC(year, month + 1, 1, 7));

  // In a month's first days the last week reaches back into the one before.
  const sinceEither = new Date(Math.min(phoenixMonthStart.getTime(), phoenixWeekStart.getTime())).toISOString();
  const thisMonth = (row: { created_at: string }) => Date.parse(row.created_at) >= phoenixMonthStart.getTime();
  const thisWeek = (row: { created_at: string }) => Date.parse(row.created_at) >= phoenixWeekStart.getTime();

  const [
    scansTodayResult,
    scansWeekResult,
    scansMtdResult,
    outstandingInvoices,
    leadsRead,
    monthlyRevenue,
    newCustomersThisMonth,
    visitsRead,
    quotesRead,
    quotesAwaitingResponse,
  ] = await Promise.all([
    supabaseServer
      .from("scans")
      .select("*", { count: "exact", head: true })
      .gte("scanned_at", phoenixTodayStart.toISOString()),
    supabaseServer
      .from("scans")
      .select("*", { count: "exact", head: true })
      .gte("scanned_at", phoenixWeekStart.toISOString()),
    supabaseServer
      .from("scans")
      .select("*", { count: "exact", head: true })
      .gte("scanned_at", phoenixMonthStart.toISOString()),
    unpaid,
    fetchLeadsSince(sinceEither),
    fetchMonthlyRevenue(),
    fetchNewCustomersThisMonth(),
    fetchMonthVisits(phoenixMonthStart, readUntil),
    fetchQuotesSince(sinceEither),
    fetchQuotesAwaitingResponse(),
  ]);

  if (scansTodayResult.error) throw scansTodayResult.error;
  if (scansWeekResult.error) throw scansWeekResult.error;
  if (scansMtdResult.error) throw scansMtdResult.error;

  // --- Revenue Pipeline / Job Mix / weekly bars, one pass over the
  // month's visits -----------------------------------------------------
  const jobIds = Array.from(
    new Set(visitsRead.map((v) => v.jobber_job_id).filter((id): id is string => Boolean(id)))
  );

  const [jobTotals, recurringJobIds, oneTimeChargesByVisit] = await Promise.all([
    fetchJobTotals(jobIds),
    fetchRecurringJobIds(jobIds),
    // One-time per-visit add-ons (Ryan, 2026-09-27: Ludeman's October
    // "One Time Urine Extraction") -- see lib/visitCharges.ts's header
    // comment. Additive on top of whatever resolveVisitValue would
    // otherwise compute for that one visit, so a single occurrence can
    // charge more than the rest of the recurring series without
    // touching jobber_jobs.total (which would repeat every month).
    fetchVisitOneTimeChargesForVisits(visitsRead.map((v) => v.jobber_visit_id)),
  ]);

  // How many of this job's visits actually land in this calendar month --
  // e.g. a weekly job normally shows up 4 times. jobTotals is a period
  // total (see fetchJobTotals's header), so a job with more than one
  // visit this month needs its total split across them, or every visit
  // counts the whole period's value on its own.
  const inMonth = (visit: MonthVisitRow) => `${visit.jobber_job_id}|${phoenixDayOf(visit.start_at ?? "").slice(0, 7)}`;
  const jobVisitsInMonth = new Map<string, number>();
  for (const visit of visitsRead) {
    if (visit.jobber_job_id) jobVisitsInMonth.set(inMonth(visit), (jobVisitsInMonth.get(inMonth(visit)) ?? 0) + 1);
  }

  function resolveVisitValue(visit: MonthVisitRow): number {
    const oneTimeExtra = sumOneTimeCharges(
      oneTimeChargesByVisit.get(visit.jobber_visit_id) ?? []
    );

    if (visit.price_override != null) {
      return toNumber(visit.price_override) + oneTimeExtra;
    }
    if (!visit.jobber_job_id) return oneTimeExtra;
    const periodTotal = jobTotals.get(visit.jobber_job_id) ?? 0;
    const visitsThisMonth = jobVisitsInMonth.get(inMonth(visit)) ?? 1;
    const baseValue = visitsThisMonth > 0 ? periodTotal / visitsThisMonth : periodTotal;
    return baseValue + oneTimeExtra;
  }

  const coming = comingDays.map((day): ComingDay => {
    const visits = visitsRead.filter((visit) => visit.start_at && phoenixDayOf(visit.start_at) === day);
    return {
      day,
      total: visits.reduce((sum, visit) => sum + resolveVisitValue(visit), 0),
      visits: visits.map((visit) => ({
        id: visit.jobber_visit_id,
        name: visit.customer_name ?? "Unnamed Customer",
        service: serviceLabel(visit.title) ?? "Visit",
        when: /completed/i.test(visit.visit_status ?? "") ? "Done" : hasSetTime(visit.start_at) ? formatTime(visit.start_at) : ANY_TIME,
      })),
    };
  });
  const monthVisits = visitsRead.filter((visit) => visit.start_at && Date.parse(visit.start_at) < phoenixMonthEnd.getTime());

  let scheduledMonthTotal = 0;
  let scheduledMonthCount = 0;
  let oneOffTotal = 0;
  let oneOffVisitCount = 0;
  const oneOffJobIds = new Set<string>();
  let recurringTotal = 0;
  let recurringVisitCount = 0;
  // Distinct recurring JOBS seen this month (as opposed to
  // recurringVisitCount, which counts every occurrence -- a weekly job
  // contributes 4 visits in a month but is still one job). Kept separate
  // from oneOffJobIds/recurringVisitCount, which the headline tiles
  // still use as before -- this is only for the job-vs-job percentage
  // below.
  const recurringJobIdsThisMonth = new Set<string>();
  const weekTotals = [0, 0, 0, 0, 0];

  for (const visit of monthVisits) {
    const value = resolveVisitValue(visit);
    const isRecurring = visit.jobber_job_id ? recurringJobIds.has(visit.jobber_job_id) : false;

    if (isRecurring) {
      recurringTotal += value;
      recurringVisitCount += 1;
      if (visit.jobber_job_id) recurringJobIdsThisMonth.add(visit.jobber_job_id);
    } else {
      oneOffTotal += value;
      oneOffVisitCount += 1;
      if (visit.jobber_job_id) oneOffJobIds.add(visit.jobber_job_id);
    }

    // Ryan (2026-09-25): "I want [Job Value by Week] to be all job
    // values, not unbilled." Reverted back to summing every visit in the
    // month regardless of billing status -- same basis as Job Mix just
    // above it.
    //
    // Ryan (2026-09-26): "Scheduled today I want to show sum of all
    // visits today and total pricing. I don't want it to be just jobs
    // remaining for the day... Unbilled this month I want to be Job
    // value for this month and should add up to the same as the job
    // value by week." Both tiles used to be gated on
    // native-invoicing-and-not-yet-invoiced (the "unbilled pipeline"
    // definition from 2026-09-25) -- that's gone now. Scheduled Today
    // and (the newly-renamed) Job Value This Month are now the exact
    // same all-visits total as weekTotals, just sliced to today and to
    // the whole month respectively, so scheduledMonthTotal always equals
    // the sum of every weekBars total by construction.
    if (visit.start_at) {
      const day = getPhoenixDateParts(new Date(visit.start_at)).day;
      const bucket = Math.min(4, Math.floor((day - 1) / 7));
      weekTotals[bucket] += value;
    }

    scheduledMonthTotal += value;
    scheduledMonthCount += 1;
  }

  const totalVisitCount = monthVisits.length;
  const totalScheduledValue = oneOffTotal + recurringTotal;
  const avgJobValueOverall = totalVisitCount > 0 ? totalScheduledValue / totalVisitCount : 0;
  const avgJobValueOneOff = oneOffVisitCount > 0 ? oneOffTotal / oneOffVisitCount : 0;
  const avgJobValueRecurring = recurringVisitCount > 0 ? recurringTotal / recurringVisitCount : 0;

  // Ryan (2026-09-25): "The one off vs recurring seems to be defaulting
  // the same way to higher numbers." Root cause: the percentage was
  // built from oneOffJobIds.size (distinct JOBS) vs recurringVisitCount
  // (total VISITS) -- comparing jobs to visits, not jobs to jobs. A
  // weekly recurring job racks up 4 visits a month against one-off's
  // near-guaranteed 1, so recurring always won regardless of the real
  // job mix. Fixed to compare distinct jobs on both sides, matching what
  // was actually asked for: "percentage of one off vs recurring jobs."
  const jobMixTotalCount = oneOffJobIds.size + recurringJobIdsThisMonth.size;
  const oneOffPercent =
    jobMixTotalCount > 0 ? Math.round((oneOffJobIds.size / jobMixTotalCount) * 100) : 0;
  const recurringPercent = jobMixTotalCount > 0 ? 100 - oneOffPercent : 0;

  const weekRanges: [number, number][] = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, 28],
    [29, daysInMonth],
  ];
  const maxWeekTotal = Math.max(...weekTotals, 1);
  const weekBars = weekRanges
    .map(([start, end], index) => ({
      label: `Wk ${index + 1}`,
      rangeLabel: start <= daysInMonth ? `${start}-${Math.min(end, daysInMonth)}` : "",
      total: weekTotals[index],
      height: Math.max(4, Math.round((weekTotals[index] / maxWeekTotal) * WEEK_BAR_MAX_HEIGHT)),
    }))
    .filter((week) => week.rangeLabel !== "");

  // --- Requests & Quotes ------------------------------------------------
  const quotesThisMonth = quotesRead.filter(thisMonth);
  const quotesThisWeekCount = quotesRead.filter(thisWeek).length;
  const quotesThisMonthValue = quotesThisMonth.reduce(
    (sum, quote) => sum + toNumber(quote.price_total),
    0
  );

  const resolvedThisMonth = quotesThisMonth
    .map((quote) => computeDisplayStatus(quote.status as QuoteStatus, quote.expires_at))
    .filter((status) => status === "accepted" || status === "declined");
  const acceptedThisMonth = resolvedThisMonth.filter((status) => status === "accepted").length;
  const quoteAcceptanceRate =
    resolvedThisMonth.length > 0 ? acceptedThisMonth / resolvedThisMonth.length : null;

  const outstandingItems: OutstandingInvoiceItem[] = outstandingInvoices.map((invoice) => ({
    id: invoice.jobber_invoice_id,
    name: invoice.customer_name || "Unnamed Customer",
    amount: formatCurrency(invoice.outstanding_balance),
    invoiceNumber: invoice.invoice_number || "—",
    customerId: invoice.jobber_client_id,
  }));

  return {
    outstandingTotal: outstandingInvoices.reduce(
      (sum, row) => sum + toNumber(row.outstanding_balance),
      0
    ),
    outstandingCount: outstandingInvoices.length,
    outstandingInvoices: outstandingItems,
    leadsThisMonthCount: leadsRead.filter(thisMonth).length,
    leadsThisWeekCount: leadsRead.filter(thisWeek).length,
    revenueThisMonth: monthlyRevenue.thisMonth,
    revenueLastMonthToDate: monthlyRevenue.lastMonthToDate,
    newCustomersThisMonth,
    scansToday: scansTodayResult.count ?? 0,
    scansWeek: scansWeekResult.count ?? 0,
    scansMtd: scansMtdResult.count ?? 0,
    coming,
    scheduledMonthTotal,
    scheduledMonthCount,
    oneOffJobCount: oneOffJobIds.size,
    oneOffTotal,
    oneOffPercent,
    recurringVisitCount,
    recurringTotal,
    recurringPercent,
    avgJobValueOverall,
    avgJobValueOneOff,
    avgJobValueRecurring,
    weekBars,
    quotesThisWeekCount,
    quotesThisMonthCount: quotesThisMonth.length,
    quotesThisMonthValue,
    quotesAwaitingResponse,
    quoteAcceptanceRate,
  };
}
