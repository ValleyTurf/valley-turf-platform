// Reads everything on the Leads & Quotes page. Rules: lib/leadsAndQuotesLogic.ts.
import "server-only";
import { cleanHowHeard, HOW_HEARD_OPTIONS } from "@/lib/howHeardOptions";
import { describeAttribution, sanitizeAttribution } from "@/lib/leadAttributionLogic";
import { loadAllCustomerContacts } from "@/lib/leadCustomers";
import { buildLines, quoteTotals, type LeadRow, type PersonLine, type QuoteRow, type QuoteTotals, type Reminder } from "@/lib/leadsAndQuotesLogic";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { normalizeEmail, normalizePhone } from "@/lib/matching";
import { listQuoteDrafts } from "@/lib/quoteDrafts";
import { summarizeQuoteSpeed, type QuoteSpeedSummary } from "@/lib/quoteSpeedLogic";
import { listAcceptedWithoutJob } from "@/lib/quotesWithoutJob";
import { referralSourceLabel } from "@/lib/referralSource";
import { supabaseServer } from "@/lib/supabase-server";

export const PERIOD_DAYS = 90;

type FullLead = LeadRow & { photo_paths: string[] | null; how_heard?: string | null; attribution?: unknown };

// What the website form and the ads tell us, on top of the line itself.
export type Person = PersonLine & {
  campaign: { name: string; slug: string } | null;
  heard: string | null;
  siteFrom: string | null;
  photos: string[];
};

export type LeadsAndQuotes = {
  people: Person[];
  speed: QuoteSpeedSummary;
  totals: QuoteTotals;
  error: string | null;
};

const photoUrl = (path: string) => supabaseServer.storage.from("lead-photos").getPublicUrl(path).data.publicUrl;

// Leads are only linked to a customer when they're added; match the rest by
// phone or email, as the rest of the CRM does.
async function linkCustomers(leads: FullLead[]): Promise<void> {
  const unlinked = leads.filter((lead) => !lead.jobber_client_id && (lead.phone || lead.email));
  if (unlinked.length === 0) return;
  const found = new Map<string, string>();
  for (const customer of await loadAllCustomerContacts()) {
    const phone = normalizePhone(customer.phone);
    const email = normalizeEmail(customer.email);
    if (phone) found.set(phone, customer.jobber_client_id);
    if (email) found.set(email, customer.jobber_client_id);
  }
  for (const lead of unlinked) {
    lead.jobber_client_id = found.get(normalizePhone(lead.phone) ?? "") ?? found.get(normalizeEmail(lead.email) ?? "") ?? null;
  }
}

// select("*") because some columns are newer than others: one that hasn't
// been added yet is simply missing instead of failing the page.
export async function loadLeadsAndQuotes(can: { leads: boolean; quotes: boolean }): Promise<LeadsAndQuotes> {
  const now = new Date();
  const [leadsResult, quotesResult, forms, reminders, campaigns, noJob] = await Promise.all([
    can.leads
      ? fetchAllRows<FullLead>((from, to) => supabaseServer.from("leads").select("*").order("id").range(from, to)).then(async (result) => {
          await linkCustomers(result.data);
          return result;
        })
      : { data: [], error: null },
    fetchAllRows<QuoteRow>((from, to) => supabaseServer.from("quotes").select("*").order("id").range(from, to)),
    can.leads ? listQuoteDrafts() : [],
    fetchAllRows<Reminder>((from, to) => supabaseServer.from("quote_followups_sent").select("quote_id, sent_at").order("id").range(from, to)),
    can.leads
      ? supabaseServer
          .from("campaigns")
          .select("id, name, alias, slug")
          .then(({ data }) => data ?? [])
      : [],
    can.quotes ? listAcceptedWithoutJob() : [],
  ]);

  const leads = leadsResult.data;
  const { lines, speedLeads } = buildLines({
    leads,
    quotes: quotesResult.data,
    forms,
    reminders: reminders.data,
    noJob: new Set(noJob.map((quote) => quote.id)),
    now,
  });

  const byId = new Map(leads.map((lead) => [lead.id, lead]));
  const campaignById = new Map(campaigns.map((campaign) => [campaign.id as string, campaign]));
  // A lead added with a quote can use any source, not just the form's list.
  const heardLabels = new Map<string, string>(HOW_HEARD_OPTIONS.map(({ value, label }) => [value, label]));
  const others = new Set(leads.flatMap((lead) => (lead.how_heard && !cleanHowHeard(lead.how_heard) ? lead.how_heard : [])));
  await Promise.all([...others].map(async (value) => heardLabels.set(value, await referralSourceLabel(value))));

  const people = lines
    // Without access to Quotes: the requests, and no prices.
    .filter((line) => can.quotes || line.leadId || line.formId)
    .map((line): Person => {
      const lead = line.leadId ? byId.get(line.leadId) : undefined;
      const campaign = line.campaignId ? campaignById.get(line.campaignId) : undefined;
      return {
        ...line,
        ...(can.quotes ? {} : { quote: null, price: null, otherQuotes: [] }),
        campaign: campaign ? { name: campaign.alias || campaign.name, slug: campaign.slug } : null,
        source: lead?.scan_count && lead.scan_count > 1 ? `${line.source}, ${lead.scan_count} scans` : line.source,
        heard: lead?.how_heard ? (heardLabels.get(lead.how_heard) ?? null) : null,
        siteFrom: describeAttribution(sanitizeAttribution(lead?.attribution)),
        photos: (lead?.photo_paths ?? []).map(photoUrl),
      };
    });

  const since = now.getTime() - PERIOD_DAYS * 86_400_000;
  return {
    people,
    speed: summarizeQuoteSpeed(
      speedLeads.filter((lead) => new Date(lead.createdAt).getTime() >= since),
      now,
    ),
    totals: quoteTotals(quotesResult.data, PERIOD_DAYS, now),
    error: leadsResult.error?.message ?? quotesResult.error?.message ?? null,
  };
}
