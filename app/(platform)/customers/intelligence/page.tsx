export const dynamic = "force-dynamic";
export const revalidate = 0;

import { CARD, CardRow, OpenCard } from "@/app/components/Cards";
import { cityName } from "@/lib/marketSummary";
import Link from "@/app/components/Link";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";
import {
  toNumber,
  formatCurrency,
  formatDateOnly,
  formatNumber,
} from "@/lib/format";
import {
  hasWonBackSince,
  isActiveWorkflowStatus,
  isDueToday,
  isOverdue,
  isReactivationCandidate,
  normalizeReactivationStatus,
} from "@/lib/reactivation";
import {
  CHURN_REASONS,
  cadenceCategoryFor,
  endedPlans,
  isDeactivationCandidate,
  isReasonLogged,
  planNeedsReason,
  type CadenceCategory,
  type EndedPlan,
  type RecurringJob,
} from "@/lib/deactivation";
import RemindMe from "@/app/components/RemindMe";
import { ExclusionSaveForm } from "./ExclusionSaveForm";
import { LoggedReason } from "./LoggedReason";
import ReactivationColumn, { type OutreachCustomer } from "./ReactivationColumn";
import { ComposeEmailForm } from "@/app/components/ComposeEmailForm";

type Customer = {
  id: string;
  jobber_client_id: string;
  full_name: string | null;
  company_name: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  recurring_service: boolean | null;
  status: string | null;
  reactivation_status: string | null;
  reactivation_last_contacted_at: string | null;
  reactivation_next_follow_up_at: string | null;
  reactivation_contact_attempts: number | null;
  permanently_canceled_at: string | null;
  permanently_canceled_reason: string | null;
};

type Invoice = {
  jobber_invoice_id: string;
  jobber_client_id: string | null;
  issue_date: string | null;
  invoice_total: number | string;
};

type CustomerSummary = {
  customer: Customer;
  invoices: Invoice[];
  lifetimeRevenue: number;
  invoiceCount: number;
  averageTicket: number;
  firstInvoiceDate: string | null;
  latestInvoiceDate: string | null;
  averageIntervalDays: number | null;
  daysSinceLastInvoice: number | null;
};

type RecurringServiceRow = {
  jobber_client_id: string | null;
  is_recurring_service: boolean | null;
  service_category: string | null;
};

type IntelligenceExclusion = {
  jobber_client_id: string;
  exclusion_type: string;
  reason: string;
  excluded_at: string | null;
};

const PHOENIX_TIME_ZONE = "America/Phoenix";

function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(`${value}T12:00:00Z`);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-US", {
    timeZone: PHOENIX_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getPhoenixToday(): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PHOENIX_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = Number(parts.find((part) => part.type === "year")?.value ?? 0);
  const month = Number(parts.find((part) => part.type === "month")?.value ?? 1);
  const day = Number(parts.find((part) => part.type === "day")?.value ?? 1);

  return new Date(Date.UTC(year, month - 1, day));
}

async function fetchCustomers(): Promise<Customer[]> {
  const rows: Customer[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("customers")
      .select(
        "id, jobber_client_id, full_name, company_name, city, phone, email, recurring_service, status, reactivation_status, reactivation_last_contacted_at, reactivation_next_follow_up_at, reactivation_contact_attempts, permanently_canceled_at, permanently_canceled_reason",
      )
      .not("jobber_client_id", "is", null)
      .order("id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as Customer[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

async function fetchRecurringServiceRows(): Promise<RecurringServiceRow[]> {
  const rows: RecurringServiceRow[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("job_service_category")
      .select("jobber_client_id, is_recurring_service, service_category")
      .eq("is_recurring_service", true)
      .not("jobber_client_id", "is", null)
      .order("jobber_job_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as RecurringServiceRow[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// Fetches every logged exclusion regardless of type — both the
// Reactivation Pipeline's permanent "Save" removals and the
// Deactivation section's cancellation-reason log live in this same
// table, distinguished only by exclusion_type. Splitting by type
// happens in the page body below.
async function fetchIntelligenceExclusions(): Promise<IntelligenceExclusion[]> {
  const { data, error } = await supabaseServer
    .from("customer_intelligence_exclusions")
    .select("jobber_client_id, exclusion_type, reason, excluded_at");

  if (error) throw error;

  return (data ?? []) as IntelligenceExclusion[];
}

function customerName(customer: Customer): string {
  return customer.full_name || customer.company_name || "Unnamed Customer";
}

function planEnding(plan: EndedPlan | undefined): string {
  if (!plan) return "Gone quiet, plan still open";
  return plan.endedAt ? `Plan ended ${formatDateOnly(plan.endedAt)}` : "Plan ended";
}

async function fetchRecurringJobs(): Promise<RecurringJob[]> {
  const { data, error } = await fetchAllRows<RecurringJob>((from, to) =>
    supabaseServer
      .from("jobber_jobs")
      .select("jobber_client_id, job_status, recurrence_frequency, recurrence_cancelled_at, completed_at")
      .eq("job_type", "RECURRING")
      .order("id")
      .range(from, to),
  );
  if (error) throw error;
  return data;
}

async function fetchInvoices(): Promise<Invoice[]> {
  const rows: Invoice[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("invoice_financials")
      .select(
        "jobber_invoice_id, jobber_client_id, issue_date, invoice_total",
      )
      .not("jobber_client_id", "is", null)
      .order("issue_date", { ascending: true })
      .order("jobber_invoice_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as Invoice[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

function daysBetween(start: string, end: string): number {
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);

  return Math.max(
    0,
    Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000),
  );
}

function buildCustomerSummaries(
  customers: Customer[],
  invoices: Invoice[],
): CustomerSummary[] {
  const invoiceMap = new Map<string, Invoice[]>();

  for (const invoice of invoices) {
    if (!invoice.jobber_client_id || !invoice.issue_date) continue;

    const existing = invoiceMap.get(invoice.jobber_client_id) ?? [];
    existing.push(invoice);
    invoiceMap.set(invoice.jobber_client_id, existing);
  }

  const today = formatDateInput(getPhoenixToday());

  return customers.map((customer) => {
    const customerInvoices = [...(invoiceMap.get(customer.jobber_client_id) ?? [])]
      .filter((invoice) => invoice.issue_date)
      .sort((a, b) =>
        String(a.issue_date).localeCompare(String(b.issue_date)),
      );

    const lifetimeRevenue = customerInvoices.reduce(
      (sum, invoice) => sum + toNumber(invoice.invoice_total),
      0,
    );

    const datedInvoices = customerInvoices.filter(
      (invoice): invoice is Invoice & { issue_date: string } =>
        Boolean(invoice.issue_date),
    );

    const intervals: number[] = [];

    for (let index = 1; index < datedInvoices.length; index += 1) {
      intervals.push(
        daysBetween(
          datedInvoices[index - 1].issue_date,
          datedInvoices[index].issue_date,
        ),
      );
    }

    const averageIntervalDays =
      intervals.length > 0
        ? intervals.reduce((sum, interval) => sum + interval, 0) /
          intervals.length
        : null;

    const firstInvoiceDate = datedInvoices[0]?.issue_date ?? null;
    const latestInvoiceDate =
      datedInvoices[datedInvoices.length - 1]?.issue_date ?? null;

    return {
      customer,
      invoices: customerInvoices,
      lifetimeRevenue,
      invoiceCount: customerInvoices.length,
      averageTicket:
        customerInvoices.length > 0
          ? lifetimeRevenue / customerInvoices.length
          : 0,
      firstInvoiceDate,
      latestInvoiceDate,
      averageIntervalDays,
      daysSinceLastInvoice: latestInvoiceDate
        ? daysBetween(latestInvoiceDate, today)
        : null,
    };
  });
}

function customerHref(customer: Customer): string {
  return `/customers/${encodeURIComponent(customer.jobber_client_id)}`;
}

function CustomerLine({ summary, sub }: { summary: CustomerSummary; sub: string }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Link href={customerHref(summary.customer)} className="min-w-0 truncate font-bold hover:underline">
          {customerName(summary.customer)}
        </Link>
        <span className="shrink-0 font-bold">{formatCurrency(summary.lifetimeRevenue)}</span>
      </div>
      <p className="mt-1 text-xs text-[#6b705c]">{sub}</p>
    </>
  );
}

export default async function CustomerIntelligencePage() {
  const [
    customers,
    invoices,
    recurringServiceRows,
    intelligenceExclusions,
    recurringJobs,
  ] = await Promise.all([
    fetchCustomers(),
    fetchInvoices(),
    fetchRecurringServiceRows(),
    fetchIntelligenceExclusions(),
    fetchRecurringJobs(),
  ]);

  const summaries = buildCustomerSummaries(customers, invoices);

  const summaryMap = new Map(
    summaries.map((summary) => [
      summary.customer.jobber_client_id,
      summary,
    ]),
  );

  const recurringClientIds = new Set(
    recurringServiceRows
      .filter((row) => row.is_recurring_service && row.jobber_client_id)
      .map((row) => row.jobber_client_id as string),
  );

  const reactivationExclusionRows = intelligenceExclusions.filter(
    (row) => row.exclusion_type === "reactivation",
  );

  const plansEnded = endedPlans(recurringJobs);

  // A reason saved here counts, unless "still active" was picked before
  // the plan ended. So does the one picked for "Permanently canceled" on
  // the customer's page, so nobody has to be logged twice.
  const deactivationExclusionRows = intelligenceExclusions.filter(
    (row) =>
      row.exclusion_type === "deactivation" &&
      isReasonLogged(row, plansEnded.get(row.jobber_client_id)),
  );
  const alreadyLogged = new Set(deactivationExclusionRows.map((row) => row.jobber_client_id));
  for (const customer of customers) {
    const id = customer.jobber_client_id;
    const reason = customer.permanently_canceled_reason;
    if (!customer.permanently_canceled_at || !reason || !plansEnded.has(id) || alreadyLogged.has(id)) continue;
    deactivationExclusionRows.push({
      jobber_client_id: id,
      exclusion_type: "deactivation",
      reason,
      excluded_at: customer.permanently_canceled_at,
    });
  }

  const reactivationExcludedClientIds = new Set(
    reactivationExclusionRows.map((row) => row.jobber_client_id),
  );

  const deactivationExcludedClientIds = new Set(
    deactivationExclusionRows.map((row) => row.jobber_client_id),
  );

  // Each recurring customer's dominant service category, used to pick a
  // cadence-appropriate "probably canceled" threshold below instead of
  // one flat day count — a semi-annual customer at 100 days is normal,
  // a monthly customer at 100 days almost certainly isn't. "Dominant"
  // here means most-frequent among their recurring jobs, since
  // job_service_category doesn't carry a per-row date to pick the most
  // recent one instead.
  const categoryCountsByClient = new Map<string, Map<CadenceCategory, number>>();

  for (const row of recurringServiceRows) {
    if (!row.is_recurring_service || !row.jobber_client_id) continue;

    const category = cadenceCategoryFor(row.service_category);
    const counts =
      categoryCountsByClient.get(row.jobber_client_id) ??
      new Map<CadenceCategory, number>();

    counts.set(category, (counts.get(category) ?? 0) + 1);
    categoryCountsByClient.set(row.jobber_client_id, counts);
  }

  const cadenceByClient = new Map<string, CadenceCategory>();

  for (const [clientId, counts] of categoryCountsByClient) {
    let bestCategory: CadenceCategory = "other";
    let bestCount = -1;

    for (const [category, count] of counts) {
      if (count > bestCount) {
        bestCategory = category;
        bestCount = count;
      }
    }

    cadenceByClient.set(clientId, bestCategory);
  }

  // A full cleaning once or twice a year has a plain "Full Cleaning" title,
  // so go by the schedule or they'd look like they went quiet.
  for (const job of recurringJobs) {
    const slow = job.recurrence_frequency;
    if (job.jobber_client_id && (slow === "annual" || slow === "semiannual")) cadenceByClient.set(job.jobber_client_id, slow);
  }

  const recurringOpportunities = summaries
    .filter(
      (summary) =>
        summary.invoiceCount >= 3 &&
        !recurringClientIds.has(summary.customer.jobber_client_id) &&
        summary.latestInvoiceDate,
    )
    .sort((a, b) => {
      if (b.invoiceCount !== a.invoiceCount) {
        return b.invoiceCount - a.invoiceCount;
      }

      return b.lifetimeRevenue - a.lifetimeRevenue;
    })
    .slice(0, 15);

  // Fresh candidates (3 to 18 months since the last invoice) plus anyone
  // already being worked, however long it's been. Recurring customers,
  // anyone taken off with a reason and anyone removed are left out.
  const now = new Date();
  const outreach: OutreachCustomer[] = summaries
    .filter((summary) => {
      const id = summary.customer.jobber_client_id;
      const status = normalizeReactivationStatus(summary.customer.reactivation_status);
      if (recurringClientIds.has(id) || reactivationExcludedClientIds.has(id) || status === "removed") return false;
      return (
        isActiveWorkflowStatus(status) ||
        isReactivationCandidate({
          invoiceCount: summary.invoiceCount,
          daysSinceLastInvoice: summary.daysSinceLastInvoice,
          isRecurring: false,
          isExcluded: false,
        })
      );
    })
    .sort((a, b) => (b.daysSinceLastInvoice ?? Infinity) - (a.daysSinceLastInvoice ?? Infinity))
    .map(({ customer, lifetimeRevenue, invoiceCount, daysSinceLastInvoice }) => ({
      id: customer.id,
      clientId: customer.jobber_client_id,
      name: customerName(customer),
      phone: customer.phone,
      email: customer.email,
      lifetimeRevenue,
      invoiceCount,
      daysSinceLastInvoice,
      attempts: customer.reactivation_contact_attempts ?? 0,
      status: normalizeReactivationStatus(customer.reactivation_status),
      followUpAt: customer.reactivation_next_follow_up_at,
      isDue: isOverdue(customer.reactivation_next_follow_up_at, now) || isDueToday(customer.reactivation_next_follow_up_at, now),
    }));

  // Counted from everyone, not the list above: a customer who came back and
  // went recurring, or was removed because it worked, is still a win
  // (Debbie Edwards, 2026-09-20). A real invoice after the last contact is
  // the proof, not the "Cleaning scheduled" status.
  const everContacted = summaries.filter((summary) => summary.customer.reactivation_last_contacted_at);
  const wonBack = everContacted.filter((summary) =>
    hasWonBackSince(summary.customer.reactivation_last_contacted_at, summary.invoices.map((invoice) => invoice.issue_date)),
  );

  // Customers whose recurring plan was closed, plus any whose plan is
  // still open but who have gone quiet well past their cadence — the population the Deactivation section
  // below asks you to log a reason for. Deliberately separate from
  // reactivationCandidates: those are non-recurring customers who were
  // never on a plan in the first place; these are ex-recurring
  // customers whose plan appears to have ended. Logging a reason here
  // only removes them from this list — it doesn't feed into
  // Reactivation Pipeline eligibility.
  const deactivationCandidates = summaries
    .filter((summary) => {
      const clientId = summary.customer.jobber_client_id;
      const isLogged = deactivationExcludedClientIds.has(clientId);

      if (planNeedsReason(plansEnded.get(clientId), summary.invoiceCount, isLogged)) return true;

      return isDeactivationCandidate({
        invoiceCount: summary.invoiceCount,
        daysSinceLastInvoice: summary.daysSinceLastInvoice,
        isRecurring: recurringClientIds.has(clientId),
        cadenceCategory: cadenceByClient.get(clientId) ?? "other",
        isLogged,
      });
    })
    // Newest cancellations first, while the reason is still fresh.
    .sort(
      (a, b) => (a.daysSinceLastInvoice ?? Infinity) - (b.daysSinceLastInvoice ?? Infinity),
    );

  // A running tally of reasons already logged — this is the actual
  // point of the feature ("start to see why people are cancelling"),
  // not just the pending queue above. Each entry also carries the full
  // customer list behind that count (via summaryMap), so the pill can
  // expand to show exactly who's in it, same collapsible pattern as
  // the Reactivation Pipeline buckets elsewhere on this page.
  // "Not a cancel" customers are still active, so they aren't shown here
  // (Ryan, 2026-12-31). If their plan really ends later they come back to
  // To Review by themselves.
  const deactivationReasonTally = CHURN_REASONS.filter((reason) => reason.value !== "not_a_cancel").map((reason) => {
    const customersForReason = deactivationExclusionRows
      .filter((row) => row.reason === reason.value)
      .map((row) => summaryMap.get(row.jobber_client_id))
      .filter((summary): summary is CustomerSummary => Boolean(summary))
      .sort((a, b) => b.lifetimeRevenue - a.lifetimeRevenue);

    return {
      ...reason,
      count: customersForReason.length,
      customers: customersForReason,
    };
  })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
              Customers
            </p>

            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Customer Intelligence
            </h1>
          </div>
        </header>

        <section className="mt-5 grid gap-4 xl:grid-cols-3">
          <article className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
            <h2 className="text-lg font-bold">Recurring Opportunities</h2>

            <div className="mt-3 space-y-2">
              {recurringOpportunities.length === 0 ? (
                <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No recurring opportunities found.</p>
              ) : (
                recurringOpportunities.map((summary) => (
                  <Link
                    key={summary.customer.jobber_client_id}
                    href={customerHref(summary.customer)}
                    className={`block ${CARD}`}
                  >
                    <CardRow
                      title={customerName(summary.customer)}
                      sub={
                        <>
                          {formatNumber(summary.invoiceCount)} invoices · {formatCurrency(summary.averageTicket)} avg ticket
                          <br />
                          {summary.customer.city && `${cityName(summary.customer.city)} · `}
                          last {formatDate(summary.latestInvoiceDate)}
                        </>
                      }
                      value={formatCurrency(summary.lifetimeRevenue)}
                    />
                  </Link>
                ))
              )}
            </div>
          </article>

          <ReactivationColumn customers={outreach} contacted={everContacted.length} wonBack={wonBack.length} />

          <article className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
            <h2 className="text-lg font-bold">Deactivations</h2>

            <div className="mt-3 space-y-2">
              {deactivationCandidates.length > 0 && (
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">
                  {formatNumber(deactivationCandidates.length)} To Review
                </p>
              )}

              {deactivationCandidates.map((summary) => (
                <div key={summary.customer.jobber_client_id} className={`px-3 py-2 ${CARD}`}>
                  <CustomerLine
                    summary={summary}
                    sub={`${planEnding(plansEnded.get(summary.customer.jobber_client_id))} · ${
                      summary.latestInvoiceDate ? `last invoice ${formatDateOnly(summary.latestInvoiceDate)}` : "never invoiced"
                    }`}
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <ExclusionSaveForm
                      jobberClientId={summary.customer.jobber_client_id}
                      exclusionType="deactivation"
                      defaultReason=""
                      reasons={CHURN_REASONS}
                    />
                    <RemindMe clientId={summary.customer.jobber_client_id} text="Check back" />
                    <ComposeEmailForm jobberClientId={summary.customer.jobber_client_id} />
                  </div>
                </div>
              ))}

              {deactivationCandidates.length > 0 && deactivationReasonTally.length > 0 && (
                <p className="pt-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">Reasons Logged</p>
              )}

              {deactivationReasonTally.map((entry) => (
                <OpenCard
                  key={entry.value}
                  title={entry.label}
                  sub={`${formatCurrency(entry.customers.reduce((sum, summary) => sum + summary.lifetimeRevenue, 0))} lifetime`}
                  value={formatNumber(entry.count)}
                >
                  {entry.customers.map((summary) => (
                    <div key={summary.customer.jobber_client_id} className="flex items-center justify-between gap-3 py-1">
                      <Link href={customerHref(summary.customer)} className="min-w-0 hover:underline">
                        <span className="block truncate font-semibold">{customerName(summary.customer)}</span>
                        <span className="text-xs text-[#6b705c]">{formatCurrency(summary.lifetimeRevenue)}</span>
                      </Link>
                      <LoggedReason
                        clientId={summary.customer.jobber_client_id}
                        name={customerName(summary.customer)}
                        reason={entry.value}
                        canClear={!summary.customer.permanently_canceled_at}
                      />
                    </div>
                  ))}
                </OpenCard>
              ))}
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}
