// Gathers the real numbers for Marketing Analytics. Math lives
// in lib/marketingReturnLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toNumber } from "@/lib/format";
import { startEarly } from "@/lib/startEarly";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { addDays } from "@/lib/cashFlowForecastLogic";
import {
  NOT_RECORDED,
  buildChannelRows,
  channelForLead,
  newCustomersByMonth,
  newCustomersFromInvoices,
  splitSpend,
  UNASSIGNED,
  type ChannelRow,
  type NewCustomerMonth,
  type SpendRule,
} from "@/lib/marketingReturnLogic";

export type NeedsSource = { clientId: string; name: string; city: string | null; revenue: number };
export type NewCustomer = { clientId: string; name: string; revenue: number };
export type SpendRuleRow = SpendRule & { id: string };

export type MarketingReturnData = {
  days: number;
  startDate: string;
  rows: ChannelRow[];
  total: ChannelRow;
  labels: Record<string, string>;
  unassignedVendors: Array<{ vendor: string; amount: number }>;
  hasHowHeard: boolean;
  needsSource: NeedsSource[];
  spendRules: SpendRuleRow[];
  customersByChannel: Record<string, NewCustomer[]>;
  months: NewCustomerMonth[];
};

async function pageAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const { data, error } = await fetchAllRows<T>(fetchPage);
  if (error) throw new Error(error.message);
  return data;
}

async function loadLeads(startDate: string) {
  // Leads in the window. how_heard exists only after migration 128, so
  // try with it and fall back without.
  let hasHowHeard = true;
  let leads: Array<{ how_heard?: string | null; source: string | null; auto_channel?: string | null }> = [];

  try {
    leads = await pageAll((from, to) =>
      supabaseServer
        .from("leads")
        .select("how_heard, source, auto_channel")
        .gte("created_at", `${startDate}T00:00:00-07:00`)
        .order("id")
        .range(from, to)
    );
  } catch {
    // auto_channel is migration 138; how_heard is 128.
    try {
      leads = await pageAll((from, to) =>
        supabaseServer
          .from("leads")
          .select("how_heard, source")
          .gte("created_at", `${startDate}T00:00:00-07:00`)
          .order("id")
          .range(from, to)
      );
    } catch {
    hasHowHeard = false;
    leads = await pageAll((from, to) =>
      supabaseServer
        .from("leads")
        .select("source")
        .gte("created_at", `${startDate}T00:00:00-07:00`)
        .order("id")
        .range(from, to)
    );
    }
  }

  return { leads, hasHowHeard };
}

export async function loadMarketingReturn(days: number): Promise<MarketingReturnData> {
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const startDate = addDays(today, -days);

  // Nothing here waits on anything else, so it's all asked for at once.
  const invoiceRowsEarly = startEarly(pageAll<{ jobber_client_id: string | null; issue_date: string | null; total: number | string; status: string | null }>(
    (from, to) =>
      supabaseServer.from("jobber_invoices").select("jobber_client_id, issue_date, total, status").order("jobber_invoice_id").range(from, to)
  ));
  const sourcesEarly = startEarly(pageAll<{
    jobber_client_id: string;
    referral_source: string | null;
    full_name: string | null;
    company_name: string | null;
    city: string | null;
  }>((from, to) =>
    supabaseServer
      .from("customers")
      .select("jobber_client_id, referral_source, full_name, company_name, city")
      .order("jobber_client_id")
      .range(from, to)
  ));
  const rulesEarly = startEarly(
    (async () =>
      supabaseServer
        .from("marketing_spend_rules")
        .select("id, vendor, channel, share, starts_on, ends_on")
        .order("vendor")
        .order("starts_on", { nullsFirst: true }))()
  );
  const labelsEarly = startEarly((async () => supabaseServer.from("referral_sources").select("value, label"))());
  const leadsEarly = startEarly(loadLeads(startDate));

  // Spend: marketing expenses in the window (positive = money out).
  const expenses = await pageAll<{ vendor: string | null; description: string | null; amount: number | string; expense_date: string }>(
    (from, to) =>
      supabaseServer
        .from("expenses")
        .select("vendor, description, amount, expense_date")
        .eq("category", "marketing")
        .gte("expense_date", startDate)
        .order("id")
        .range(from, to)
  );

  // Before migration 154 is run there are no rules; the word list still
  // matches the common ad vendors.
  const { data: ruleRows, error: rulesError } = await rulesEarly;
  if (rulesError) console.error("Marketing spend rules lookup failed:", rulesError.message);
  const spendRules: SpendRuleRow[] = (ruleRows ?? []).map((r) => ({
    id: r.id as string,
    vendor: r.vendor as string,
    channel: r.channel as string,
    share: toNumber(r.share as number | string),
    startsOn: r.starts_on as string | null,
    endsOn: r.ends_on as string | null,
  }));

  const spend = expenses
    .filter((e) => toNumber(e.amount) > 0)
    .flatMap((e) =>
      splitSpend(
        { vendor: e.vendor, description: e.description, date: String(e.expense_date).slice(0, 10), amount: toNumber(e.amount) },
        spendRules
      ).map((part) => ({ ...part, vendor: (e.vendor ?? e.description ?? "Unknown").trim() || "Unknown" }))
    );

  const unassignedByVendor = new Map<string, number>();
  for (const s of spend) {
    if (s.channel === UNASSIGNED) {
      unassignedByVendor.set(s.vendor, (unassignedByVendor.get(s.vendor) ?? 0) + s.amount);
    }
  }

  const { leads, hasHowHeard } = await leadsEarly;

  // Every invoice, to find each customer's first one and what they've been
  // invoiced since. CRM invoices are in here too, through their mirror row
  // (lib/payments.ts). Adding the `invoices` table on top counted them
  // twice, which doubled every channel's revenue until 2026-12-31.
  const invoiceRows = await invoiceRowsEarly;

  const invoices = invoiceRows
    .filter((i) => i.jobber_client_id && i.issue_date && !["void", "draft"].includes(String(i.status ?? "").toLowerCase()))
    .map((i) => ({
      clientId: i.jobber_client_id as string,
      issueDate: String(i.issue_date).slice(0, 10),
      amount: toNumber(i.total),
    }));

  const newCustomers = newCustomersFromInvoices(invoices, startDate);

  const sources = await sourcesEarly;
  const sourceById = new Map(sources.map((c) => [c.jobber_client_id, c.referral_source]));

  const revenueById = new Map(newCustomers.map((c) => [c.clientId, c.revenue]));
  const needsSource: NeedsSource[] = sources
    .filter((c) => !c.referral_source && revenueById.has(c.jobber_client_id))
    .map((c) => ({
      clientId: c.jobber_client_id,
      name: c.full_name || c.company_name || "Unnamed customer",
      city: c.city?.trim() || null,
      revenue: revenueById.get(c.jobber_client_id) ?? 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const nameById = new Map(sources.map((c) => [c.jobber_client_id, c.full_name || c.company_name || "Unnamed customer"]));
  const customersByChannel: Record<string, NewCustomer[]> = {};
  for (const c of [...newCustomers].sort((a, b) => b.revenue - a.revenue)) {
    const channel = sourceById.get(c.clientId) || NOT_RECORDED;
    (customersByChannel[channel] ??= []).push({ clientId: c.clientId, name: nameById.get(c.clientId) ?? "Unnamed customer", revenue: c.revenue });
  }

  const { rows, total } = buildChannelRows({
    spend: spend.map((s) => ({ channel: s.channel, amount: s.amount })),
    leads: leads.map((l) => ({ channel: channelForLead(l.how_heard ?? null, l.source, l.auto_channel ?? null) })),
    customers: newCustomers.map((c) => ({
      channel: sourceById.get(c.clientId) || NOT_RECORDED,
      revenue: c.revenue,
    })),
  });

  const { data: sourceRows } = await labelsEarly;
  const labels: Record<string, string> = {
    [NOT_RECORDED]: "Not recorded",
    [UNASSIGNED]: "Spend not matched to a channel",
  };
  for (const r of sourceRows ?? []) labels[r.value as string] = r.label as string;

  return {
    days,
    startDate,
    rows,
    total,
    labels,
    unassignedVendors: Array.from(unassignedByVendor.entries())
      .map(([vendor, amount]) => ({ vendor, amount }))
      .sort((a, b) => b.amount - a.amount),
    hasHowHeard,
    needsSource,
    spendRules,
    customersByChannel,
    months: newCustomersByMonth(invoices, today, 12),
  };
}
