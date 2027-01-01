// Leads & Quotes: one line per person, with their request and their quote
// together (Ryan, 2027-01-01). Anyone still in play is Active; the rest sit
// in closed sections. Pure, unit-tested; lib/leadsAndQuotes.ts reads the data.
import { parseOneLineAddress } from "@/lib/addressParse";
import { declineReason, NOT_READY } from "@/lib/declineReasons";
import { normalizeEmail, normalizePhone } from "@/lib/matching";
import { phoenixToday, toPhoenixDateString } from "@/lib/phoenixDate";
import { formatPhone } from "@/lib/phoneFormat";
import { planLabel } from "@/lib/quotePlansLogic";
import { elapsedMinutes, firstQuoteSentAt, formatDuration, type SpeedLead } from "@/lib/quoteSpeedLogic";
import { computeDisplayStatus, isQuoteStatus, quoteStatusLabel, type QuoteStatus } from "@/lib/quotes";
import { shortDay } from "@/lib/shortDay";

export type LeadRow = {
  id: string;
  created_at: string;
  status: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  address_formatted: string | null;
  address_validation_status: string | null;
  source: string | null;
  campaign_id: string | null;
  scan_count: number | null;
  notes: string | null;
  turf_size_range: string | null;
  sms_consent: boolean | null;
  jobber_client_id: string | null;
};

export type QuoteRow = {
  id: string;
  quote_number: number | string;
  created_at: string;
  status: string;
  lead_id: string | null;
  customer_id: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_phone: string | null;
  recipient_address: string | null;
  service_category: string | null;
  turf_size_range: string | null;
  price_total: number | string | null;
  expires_at: string | null;
  sent_at: string | null;
  viewed_at: string | null;
  responded_at: string | null;
  response_note: string | null;
  created_by_name: string | null;
  jobber_job_id: string | null;
  job_creation_error: string | null;
  // Newer columns; missing until their migrations are run.
  renewal_requested_at?: string | null;
  plan_choice?: string | null;
};

export type UnfinishedForm = {
  id: string;
  updated_at: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  street: string | null;
  city: string | null;
  zip: string | null;
  turf_size_range: string | null;
  notes: string | null;
};

export type Reminder = { quote_id: string; sent_at: string };

export type PersonState = "new" | "form" | "draft" | "still" | "stuck" | "sent" | "accepted" | "expired" | "declined" | "lost" | "cant";
export type SectionKey = "active" | "accepted" | "expired" | "declined" | "cant";

// Closed sections, in the order they're shown.
export const CLOSED_SECTIONS: { key: Exclude<SectionKey, "active">; label: string }[] = [
  { key: "accepted", label: "Accepted" },
  { key: "expired", label: "Expired" },
  { key: "declined", label: "Declined or Lost" },
  { key: "cant", label: "Can't Quote" },
];

const SECTION: Record<PersonState, SectionKey> = {
  new: "active",
  form: "active",
  draft: "active",
  still: "active",
  stuck: "active",
  sent: "active",
  accepted: "accepted",
  expired: "expired",
  declined: "declined",
  lost: "declined",
  cant: "cant",
};

export type PersonLine = {
  key: string;
  state: PersonState;
  section: SectionKey;
  // Waiting on the business, not on the customer.
  needsYou: boolean;
  status: string;
  name: string;
  city: string | null;
  cameIn: string;
  cameInLabel: string;
  leadId: string | null;
  formId: string | null;
  clientId: string | null;
  contacted: boolean;
  quote: { id: string; number: string; service: string } | null;
  price: number | null;
  jobId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  addressCheck: string | null;
  source: string;
  campaignId: string | null;
  turfSize: string | null;
  notes: string | null;
  textsOk: boolean;
  dates: [label: string, value: string][];
  why: string | null;
  otherQuotes: { id: string; label: string }[];
  earlierRequests: { id: string; label: string }[];
};

const ADDRESS_CHECK: Record<string, string> = {
  fix: "Needs Fix",
  confirm: "Please Confirm",
  confirm_add_subpremises: "Please Confirm",
  accept: "Verified",
};

const SHORT_REASON: Record<string, string> = {
  "The price is too high": "price",
  [NOT_READY]: "not ready yet",
  "I went with someone else": "went with someone else",
  "I'll clean it myself": "cleaning it themselves",
};

const time = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
const newestFirst = (a: { created_at: string }, b: { created_at: string }) => time(b.created_at) - time(a.created_at);
const sentTime = (quote: QuoteRow) => quote.sent_at ?? quote.created_at;
const amount = (quote: QuoteRow) => (quote.price_total === null || quote.price_total === "" ? null : Number(quote.price_total));

export function displayStatus(quote: Pick<QuoteRow, "status" | "expires_at">, now: Date): QuoteStatus {
  return isQuoteStatus(quote.status) ? computeDisplayStatus(quote.status, quote.expires_at, now) : "draft";
}

// Two records are the same person when any of these match.
function contactKeys(clientId: string | null, phone: string | null, email: string | null): string[] {
  const digits = normalizePhone(phone);
  const address = normalizeEmail(email);
  return [clientId && `c:${clientId}`, digits && `p:${digits}`, address && `e:${address}`].filter((key): key is string => Boolean(key));
}
const leadKeys = (lead: LeadRow) => contactKeys(lead.jobber_client_id, lead.phone, lead.email);
const quoteKeys = (quote: QuoteRow) => contactKeys(quote.customer_id, quote.recipient_phone, quote.recipient_email);
const overlap = (a: string[], b: string[]) => a.some((key) => b.includes(key));

const manualStatus = (lead: LeadRow | null) => (lead?.status || "new").toLowerCase();
const isLost = (lead: LeadRow | null) => ["lost", "dead"].includes(manualStatus(lead));

// Which quote a person's line is about, and where that leaves them.
// `noJob` holds accepted quotes whose job was never made.
export function whereTheyStand(
  lead: LeadRow | null,
  quotes: QuoteRow[],
  noJob: Set<string>,
  now: Date,
): { state: PersonState; quote: QuoteRow | null } {
  const newest = [...quotes].sort(newestFirst);
  const accepted = newest.filter((quote) => quote.status === "accepted");
  const stuck = accepted.find((quote) => noJob.has(quote.id));
  if (stuck) return { state: "stuck", quote: stuck };
  if (isLost(lead) && accepted.length === 0) return { state: "lost", quote: newest[0] ?? null };

  const draft = newest.find((quote) => displayStatus(quote, now) === "draft");
  if (draft) return { state: "draft", quote: draft };

  // Once they say yes, the other quotes sent before that are settled too.
  const acceptedAt = Math.max(0, ...accepted.map((quote) => time(quote.responded_at ?? quote.created_at)));
  const open = newest.filter((quote) => quote.status !== "accepted" && time(quote.created_at) > acceptedAt);
  const sent = open.find((quote) => displayStatus(quote, now) === "sent");
  if (sent) return { state: "sent", quote: sent };
  const latest = open[0];
  if (latest?.renewal_requested_at && displayStatus(latest, now) === "expired") return { state: "still", quote: latest };
  if (manualStatus(lead) === "needs_info") return { state: "cant", quote: newest[0] ?? null };
  if (latest) return { state: displayStatus(latest, now) === "declined" ? "declined" : "expired", quote: latest };
  if (accepted.length > 0) return { state: "accepted", quote: accepted[0] };
  if (["converted", "won"].includes(manualStatus(lead))) return { state: "accepted", quote: null };
  return { state: "new", quote: null };
}

// "Dec 16, 12:52 PM"
export function dayAndTime(iso: string, now: Date): string {
  const clock = new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
  return `${shortDay(toPhoenixDateString(iso), phoenixToday(now))}, ${clock}`;
}

function daysAgo(iso: string, now: Date): number {
  return Math.max(0, Math.round((Date.parse(phoenixToday(now)) - Date.parse(toPhoenixDateString(iso) ?? "")) / 86_400_000));
}

function agoLabel(iso: string, now: Date): string {
  const days = daysAgo(iso, now);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

function cameInLabel(iso: string, now: Date): string {
  const days = daysAgo(iso, now);
  if (days === 0) return dayAndTime(iso, now).replace(/^.*?, /, "Today, ");
  return days === 1 ? "Yesterday" : shortDay(toPhoenixDateString(iso), phoenixToday(now));
}

// "6419 Sonoma Way, Florence, AZ 85132": no country, no ZIP+4.
const tidyAddress = (address: string | null) =>
  address
    ?.replace(/,\s*(USA|US|United States)\s*$/i, "")
    .replace(/\b(\d{5})-\d{4}\b/, "$1")
    .trim() || null;

function statusText(state: PersonState, lead: LeadRow | null, quote: QuoteRow | null, now: Date): string {
  switch (state) {
    case "new": {
      const waiting = lead ? elapsedMinutes(lead.created_at, now) : null;
      return [manualStatus(lead) === "contacted" ? "Contacted" : "New", waiting !== null && `waiting ${formatDuration(waiting)}`]
        .filter(Boolean)
        .join(", ");
    }
    case "form":
      return "Didn't finish the form";
    case "draft":
      return "Draft, not sent";
    case "still":
      return "Still interested";
    case "stuck":
      return "Accepted, job not made";
    case "sent":
      return `Sent ${agoLabel(sentTime(quote!), now)}`;
    case "accepted":
      return quote?.plan_choice ? `Accepted, ${planLabel(quote.plan_choice).toLowerCase()}` : "Accepted";
    case "expired":
      return "Expired";
    case "declined": {
      const reason = SHORT_REASON[declineReason(quote?.response_note ?? null) ?? ""];
      return reason ? `Declined, ${reason}` : "Declined";
    }
    case "lost":
      return "Lost";
    case "cant":
      return "Need info";
  }
}

function quoteDates(state: PersonState, lead: LeadRow | null, quotes: QuoteRow[], quote: QuoteRow | null, reminders: string[], now: Date) {
  const dates: [string, string][] = [];
  if (!quote || quote.status === "draft") return dates;
  const firstSent = firstQuoteSentAt(quotes);
  const minutes = lead && lead.source !== "Quote" && firstSent ? elapsedMinutes(lead.created_at, firstSent) : null;
  if (minutes !== null) dates.push(["Quoted in", formatDuration(minutes)]);
  dates.push(["Sent", dayAndTime(sentTime(quote), now)]);
  if (quote.viewed_at) dates.push(["Opened", dayAndTime(quote.viewed_at, now)]);
  else if (state === "sent") dates.push(["Opened", "Not yet"]);
  reminders.forEach((sentAt, index) =>
    dates.push([["First reminder", "Second reminder"][index] ?? `Reminder ${index + 1}`, dayAndTime(sentAt, now)]),
  );
  if (quote.responded_at && (quote.status === "accepted" || quote.status === "declined")) {
    dates.push([quoteStatusLabel(quote.status), dayAndTime(quote.responded_at, now)]);
  }
  if (quote.expires_at && displayStatus(quote, now) === "expired") {
    dates.push(["Expired", shortDay(quote.expires_at, phoenixToday(now))]);
  }
  if (state === "still" && quote.renewal_requested_at) dates.push(["Still interested", dayAndTime(quote.renewal_requested_at, now)]);
  return dates;
}

export function buildLines({
  leads,
  quotes,
  forms,
  reminders,
  noJob,
  now,
}: {
  leads: LeadRow[];
  quotes: QuoteRow[];
  forms: UnfinishedForm[];
  reminders: Reminder[];
  noJob: Set<string>;
  now: Date;
}): { lines: PersonLine[]; speedLeads: SpeedLead[] } {
  const remindersFor = new Map<string, string[]>();
  for (const { quote_id, sent_at } of [...reminders].sort((a, b) => time(a.sent_at) - time(b.sent_at))) {
    remindersFor.set(quote_id, [...(remindersFor.get(quote_id) ?? []), sent_at]);
  }

  // Each quote goes with the request it answers: the lead it was written
  // for, or that person's latest request before it.
  const requests = [...leads].sort(newestFirst).map((lead) => ({ lead, keys: leadKeys(lead), quotes: [] as QuoteRow[], earlier: [] as LeadRow[] }));
  const byLeadId = new Map(requests.map((request) => [request.lead.id, request]));
  const alone: { keys: string[]; quotes: QuoteRow[] }[] = [];
  for (const quote of [...quotes].sort(newestFirst)) {
    const keys = quoteKeys(quote);
    const request =
      (quote.lead_id ? byLeadId.get(quote.lead_id) : undefined) ??
      requests.find(({ lead, keys: theirs }) => time(lead.created_at) <= time(quote.created_at) && overlap(theirs, keys));
    if (request) {
      request.quotes.push(quote);
      continue;
    }
    const group = alone.find((other) => overlap(other.keys, keys));
    if (group) {
      group.quotes.push(quote);
      group.keys.push(...keys);
    } else alone.push({ keys, quotes: [quote] });
  }

  // Someone who asked twice is one line: an older request with no quote of
  // its own folds into the newer one.
  const shown = requests.filter((request, index) => {
    if (request.quotes.length > 0 || !["new", "contacted"].includes(manualStatus(request.lead))) return true;
    const newer = requests.slice(0, index).findLast((other) => !isLost(other.lead) && overlap(other.keys, request.keys));
    newer?.earlier.push(request.lead, ...request.earlier);
    return !newer;
  });

  const line = (lead: LeadRow | null, theirs: QuoteRow[], earlier: LeadRow[]): PersonLine => {
    const { state, quote } = whereTheyStand(lead, theirs, noJob, now);
    const address = tidyAddress(
      lead?.address_formatted ||
        [lead?.address, lead?.city, [lead?.state, lead?.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") ||
        quote?.recipient_address ||
        null,
    );
    const section = SECTION[state];
    const cameIn = lead?.created_at ?? quote!.created_at;
    const phone = lead?.phone || quote?.recipient_phone || null;
    return {
      key: lead ? `lead-${lead.id}` : `quote-${quote!.id}`,
      state,
      section,
      needsYou: section === "active" && state !== "sent",
      status: statusText(state, lead, quote, now),
      name:
        quote?.recipient_name ||
        [lead?.first_name, lead?.last_name].filter(Boolean).join(" ") ||
        lead?.email ||
        (phone ? formatPhone(phone) : "No name"),
      city: lead?.city || parseOneLineAddress(address).city,
      cameIn,
      cameInLabel: cameInLabel(cameIn, now),
      leadId: lead?.id ?? null,
      formId: null,
      clientId: lead?.jobber_client_id ?? quote?.customer_id ?? null,
      contacted: manualStatus(lead) === "contacted",
      quote: quote ? { id: quote.id, number: String(quote.quote_number), service: quote.service_category || "General" } : null,
      price: quote ? amount(quote) : null,
      jobId: quote?.jobber_job_id ?? null,
      phone: phone && formatPhone(phone),
      email: lead?.email || quote?.recipient_email || null,
      address,
      addressCheck: ADDRESS_CHECK[lead?.address_validation_status ?? ""] ?? null,
      source: !lead || lead.source === "Quote" ? `Added by ${quote?.created_by_name || "you"}` : lead.source || "Not known",
      campaignId: lead?.campaign_id ?? null,
      turfSize: lead?.turf_size_range || quote?.turf_size_range || null,
      notes: lead?.source === "Quote" ? null : lead?.notes || null,
      textsOk: lead?.sms_consent !== false,
      dates: quoteDates(state, lead, theirs, quote, quote ? (remindersFor.get(quote.id) ?? []) : [], now),
      why: state === "stuck" ? quote!.job_creation_error : quote?.status === "declined" ? quote.response_note : null,
      otherQuotes: theirs
        .filter((other) => other.id !== quote?.id)
        .sort(newestFirst)
        .map((other) => ({ id: other.id, label: `Quote ${other.quote_number}, ${quoteStatusLabel(displayStatus(other, now)).toLowerCase()}` })),
      earlierRequests: earlier.map((other) => ({ id: other.id, label: dayAndTime(other.created_at, now) })),
    };
  };

  const fromForm = (form: UnfinishedForm): PersonLine => ({
    key: `form-${form.id}`,
    state: "form",
    section: "active",
    needsYou: true,
    status: statusText("form", null, null, now),
    name: form.full_name || form.email || (form.phone ? formatPhone(form.phone) : "No name given"),
    city: form.city,
    cameIn: form.updated_at,
    cameInLabel: cameInLabel(form.updated_at, now),
    leadId: null,
    formId: form.id,
    clientId: null,
    contacted: false,
    quote: null,
    price: null,
    jobId: null,
    phone: form.phone && formatPhone(form.phone),
    email: form.email,
    address: [form.street, form.city, form.zip].filter(Boolean).join(", ") || null,
    addressCheck: null,
    source: "Website Form",
    campaignId: null,
    turfSize: form.turf_size_range,
    notes: form.notes,
    // They never sent the form, so they never agreed to texts.
    textsOk: false,
    dates: [],
    why: null,
    otherQuotes: [],
    earlierRequests: [],
  });

  const fromLeads = shown.map((request) => ({ request, line: line(request.lead, request.quotes, request.earlier) }));
  const lines = [...fromLeads.map((entry) => entry.line), ...alone.map((group) => line(null, group.quotes, [])), ...forms.map(fromForm)].sort(
    (a, b) => Number(b.needsYou) - Number(a.needsYou) || time(b.cameIn) - time(a.cameIn),
  );

  const speedLeads = fromLeads.map(({ request, line: { state } }) => ({
    createdAt: request.lead.created_at,
    firstQuoteSentAt: firstQuoteSentAt(request.quotes),
    accepted: state === "accepted" || state === "stuck",
    waiting: state === "new" || state === "draft",
  }));
  return { lines, speedLeads };
}

export type QuoteTotals = { acceptedCount: number; acceptedTotal: number; closed: number; closedAccepted: number };

// The Accepted and Close Rate boxes. Close rate is out of the quotes sent in
// the period that are finished one way or the other, so one sent this morning
// doesn't count against it.
export function quoteTotals(quotes: QuoteRow[], days: number, now: Date): QuoteTotals {
  const since = now.getTime() - days * 86_400_000;
  const accepted = quotes.filter((quote) => quote.status === "accepted" && time(quote.responded_at ?? quote.created_at) >= since);
  const closed = quotes.filter((quote) => time(sentTime(quote)) >= since && ["accepted", "declined", "expired"].includes(displayStatus(quote, now)));
  return {
    acceptedCount: accepted.length,
    acceptedTotal: accepted.reduce((total, quote) => total + (amount(quote) ?? 0), 0),
    closed: closed.length,
    closedAccepted: closed.filter((quote) => quote.status === "accepted").length,
  };
}
