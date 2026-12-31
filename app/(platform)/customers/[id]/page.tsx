export const dynamic = "force-dynamic";
export const revalidate = 0;

import BookingConfirmationButton from "@/app/components/BookingConfirmationButton";
import { deliveryBadge } from "@/lib/textDeliveryStatus";
import EarlierRecords from "./EarlierRecords";
import RemindMe from "@/app/components/RemindMe";
import Link from "@/app/components/Link";
import { isNativeId } from "@/lib/nativeJobs";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllCustomers } from "@/lib/allCustomers";
import { normalizeEmail, normalizePhone } from "@/lib/matching";
import { getCurrentUser } from "@/lib/currentUser";
import {
  updateCustomerProfile,
  updateGeneralNotes,
  removeVisitPhoto,
  removeImportedJobNotePhoto,
  generateAutopayLink,
  toggleAutopay,
  updateVisitNoteText,
  deleteVisitNoteAction,
} from "./actions";
import { getPaymentMethodByClientId } from "@/lib/autopay";
import { methodLabel } from "@/lib/paymentMethodLabel";
import { CHURN_REASONS } from "@/lib/deactivation";
import { PermanentlyCanceledForm } from "./PermanentlyCanceledForm";
import { saveVisitCosts } from "../../materials/actions";
import { getVisitNotesForClient, type VisitNoteGroup } from "@/lib/visitNotes";
import { getJobberJobNotesForClient, type JobberJobNote } from "@/lib/jobberJobNotes";
import {
  getContactHistoryForCustomer,
  type ContactHistoryEntry,
} from "@/lib/contactHistory";
import { loadVoicemailTranscripts } from "@/lib/voicemailTranscripts";
import TurfSizeField from "./TurfSizeField";
import ReferralSourceField, {
  type ReferralPickerCustomer,
  type ReferralQrCampaign,
  type ReferralSourceOption,
} from "@/app/components/ReferralSourceField";
import { listActiveReferralSources } from "@/lib/referralSource";
import AddVisitNoteForm from "./AddVisitNoteForm";
import VisitNoteItem from "./VisitNoteItem";
import PhotoGrid from "@/app/components/PhotoGrid";
import AddJobModal from "@/app/components/AddJobModal";
import { ComposeEmailForm } from "@/app/components/ComposeEmailForm";
import { ComposeSmsForm } from "@/app/components/ComposeSmsForm";
import CustomerContactsSection from "./CustomerContactsSection";
import { listContactsForCustomer } from "@/lib/customerContacts";
import { listAddressesForCustomer } from "@/lib/customerAddresses";
import ResendInvoiceButton from "./ResendInvoiceButton";
import MarkPaidButton from "./MarkPaidButton";
import ChargeCardButton from "./ChargeCardButton";
import AutopayScheduleForm from "./AutopayScheduleForm";
import CustomerTagsEditor from "./CustomerTagsEditor";
import { fetchTagsByClient, listAllTags } from "@/lib/customerTags";
import EmailAutopayLinkButton from "./EmailAutopayLinkButton";
import UpdateCardLinkButton from "./UpdateCardLinkButton";
import { getBaseUrl } from "@/lib/baseUrl";
import VacationHoldCard, { type VacationHoldView } from "./VacationHoldCard";
import { listHoldsForClient, phoenixToday } from "@/lib/vacationHolds";
import { startEarly } from "@/lib/startEarly";
import { BellIcon, MailIcon, MessageSquareIcon, PhoneCallIcon } from "@/app/components/icons";
import { listRecurringNativeJobsForClient } from "@/lib/nativeJobs";
import { formatHoldRange, holdStatus } from "@/lib/vacationHoldLogic";
import ProfitTimeframePicker from "./ProfitTimeframePicker";
import Pagination from "./Pagination";
import { LogCallForm, type CallNumber } from "./LogCallForm";
import {
  toNumber,
  formatCurrency,
  formatCurrencyPrecise,
  formatDateOnly as formatDate,
  formatNumber,
} from "@/lib/format";
import { toDateOnly, toPhoenixDateString } from "@/lib/phoenixDate";
import {
  PROFIT_TRACKING_START_DATE,
  PROFIT_TRACKING_START_LABEL,
  GOOD_MARGIN_PCT,
  LOW_MARGIN_PCT,
  isProfitTracked,
  marginPercent,
  marginTier,
} from "@/lib/profitTracking";
import { allocateInvoices } from "@/lib/visitInvoiceMatch";
import { buildServiceMonths } from "@/lib/serviceMonths";
import {
  getClientInvoiceRows,
  getClientVisitLinks,
  linkVisitsToInvoices,
} from "@/lib/visitDetail";
import { isCollectedPayment, nextReminder } from "@/lib/visitDetailLogic";
import { netCollectedAmount } from "@/lib/refundLogic";
import RefundButton from "./RefundButton";
import { describeAutopaySchedule } from "@/lib/autopayTiming";
import {
  buildVisitRows,
  filterRows,
  isVisitFilter,
  type VisitFilter,
  type VisitRowInput,
} from "@/lib/visitTableRows";
import { getCustomerJobCostingSummary } from "@/lib/jobCostingSummary";
import { loadNotificationPrefs, prefsFor } from "@/lib/notificationPrefs";
import { describePrefs } from "@/lib/notificationPrefsLogic";
import { getBusiness } from "@/lib/business";
import { reviewAskMessage } from "@/lib/customerMessages";
import { loadReviewStatus, reviewLink } from "@/lib/reviewAsks";
import { reviewStanding } from "@/lib/reviewAsksLogic";
import ReviewChip from "./ReviewChip";
import { isQuoteStatus, computeDisplayStatus } from "@/lib/quotes";
import {
  type MaterialOption,
  type EquipmentOption,
  type VisitCostBreakdown,
  type CustomerVisit,
  getMaterialsList,
  getEquipmentList,
  getNextVisit,
  getUpcomingVisits,
  loadVisitFinancials,
  formatDurationMinutes,
  getPastVisits,
} from "@/lib/customerVisitData";
import { timeParts } from "@/lib/visitTime";

// Profitability panel in the header (Ryan, 2026-09-20): job costing
// (materials/labor/overhead) only started getting tracked in August
// 2026, so a true "lifetime" Estimated Profit is misleading for any
// customer with history before then -- this panel replaces that with a
// figure scoped to a real window, defaulting to everything since
// tracking started, with a picker for other windows. Lifetime Collected
// stays where it was (Contact Information card) since that figure has
// always been a true lifetime total, unaffected by when cost tracking
// began.
type ProfitTimeframe =
  | "since-tracking"
  | "last-month"
  | "this-month"
  | "last-90-days"
  | "ytd"
  | "all-time";


// Ryan's call, 2026-09-20: 60% is the target for a lot of customers, but
// not a one-size-fits-all number -- some plans/customers are reasonably
// priced to a lower margin on purpose. Picker instead of a fixed
// constant so "what would it take to hit 40/50/60/70%" can be checked
// per customer rather than only ever being told about 60.
const MARGIN_TARGET_OPTIONS: { value: string; label: string }[] = [
  { value: "40", label: "40%" },
  { value: "50", label: "50%" },
  { value: "60", label: "60%" },
  { value: "70", label: "70%" },
];

const DEFAULT_MARGIN_TARGET_PCT = 60;

function isMarginTargetOption(value: string | undefined): boolean {
  return MARGIN_TARGET_OPTIONS.some((option) => option.value === value);
}

const PROFIT_TIMEFRAME_OPTIONS: { value: ProfitTimeframe; label: string }[] = [
  { value: "since-tracking", label: "Since Aug 2026" },
  { value: "last-month", label: "Last Month" },
  { value: "this-month", label: "This Month" },
  { value: "last-90-days", label: "Last 90 Days" },
  { value: "ytd", label: "YTD" },
  { value: "all-time", label: "All Time" },
];

function isProfitTimeframe(value: string | undefined): value is ProfitTimeframe {
  return PROFIT_TIMEFRAME_OPTIONS.some((option) => option.value === value);
}

function getProfitDateRange(timeframe: ProfitTimeframe): {
  startDate: string | null;
  endDate: string;
} {
  const todayStr =
    toPhoenixDateString(new Date().toISOString()) ?? PROFIT_TRACKING_START_DATE;
  const [year, month, day] = todayStr.split("-").map(Number);
  const today = new Date(Date.UTC(year, month - 1, day));

  if (timeframe === "since-tracking") {
    return { startDate: PROFIT_TRACKING_START_DATE, endDate: todayStr };
  }

  if (timeframe === "last-month") {
    const lastMonthStart = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)
    );
    const lastMonthEnd = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)
    );
    return {
      startDate: lastMonthStart.toISOString().slice(0, 10),
      endDate: lastMonthEnd.toISOString().slice(0, 10),
    };
  }

  if (timeframe === "this-month") {
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    return { startDate: start.toISOString().slice(0, 10), endDate: todayStr };
  }

  if (timeframe === "last-90-days") {
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() - 89);
    return { startDate: start.toISOString().slice(0, 10), endDate: todayStr };
  }

  if (timeframe === "ytd") {
    const start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    return { startDate: start.toISOString().slice(0, 10), endDate: todayStr };
  }

  return { startDate: null, endDate: todayStr }; // all-time
}

// Standard "work backward from a target margin" formula: to hit margin m
// while holding total cost fixed, revenue needs to be cost / (1 - m).
// Spread evenly across however many invoices fell in the timeframe so it
// reads as "what would each visit/month need to charge" rather than one
// lump figure -- returns null when there's nothing to divide by (no
// invoices) or no real cost data logged yet (would otherwise suggest a
// misleading $0).
function computeTargetPricePerInvoice(
  summary: {
    directCost: number;
    overhead: number;
    invoiceCount: number;
  },
  targetMarginPct: number
): number | null {
  const totalCost = summary.directCost + summary.overhead;
  if (summary.invoiceCount === 0 || totalCost <= 0) return null;

  const revenueNeeded = totalCost / (1 - targetMarginPct / 100);
  return revenueNeeded / summary.invoiceCount;
}

// Ryan (2026-09-20): Past Visits, Payment History, Recent Invoices,
// Native Invoices, Recent Jobs, and Recent Quotes all just showed a
// flat "N most recent" slice with no way to see the rest -- this makes
// every one of them a real click-to-page-2/3 list instead, all sharing
// the same 5-per-page size and the same helper below. Each section
// tracks its own page in its own query param (see PaginationParamName)
// so paging one list leaves the other five, and the Profitability
// panel's own profitRange/marginTarget, untouched.
const LIST_PAGE_SIZE = 5;

function paginateList<T>(
  items: T[],
  rawPage: string | undefined,
  pageSize: number = LIST_PAGE_SIZE
): { pageItems: T[]; totalPages: number; currentPage: number; totalCount: number } {
  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const parsed = Number(rawPage);
  const requestedPage = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  const currentPage = Math.min(requestedPage, totalPages);
  const start = (currentPage - 1) * pageSize;

  return {
    pageItems: items.slice(start, start + pageSize),
    totalPages,
    currentPage,
    totalCount,
  };
}

type CustomerDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    profitRange?: string;
    marginTarget?: string;
    visitsPage?: string;
    upcomingVisitsPage?: string;
    paymentsPage?: string;
    invoicesPage?: string;
    jobsPage?: string;
    quotesPage?: string;
    tab?: string;
    show?: string;
  }>;
};

type JobberEmail = {
  address: string;
};

type JobberPhone = {
  number: string;
};

type JobberProperty = {
  id: string;
  jobberWebUri: string | null;
  address: {
    street1: string | null;
    street2: string | null;
    city: string | null;
    province: string | null;
    postalCode: string | null;
    country: string | null;
  } | null;
};

type JobberJob = {
  id: string;
  jobNumber: number | string | null;
  title: string | null;
  jobStatus: string | null;
  jobType: string | null;
  total: number | string | null;
  startAt: string | null;
  endAt: string | null;
  completedAt: string | null;
  jobberWebUri: string | null;
};

type JobberQuote = {
  id: string;
  quoteNumber: string | number | null;
  title: string | null;
  quoteStatus: string | null;
  createdAt: string | null;
  transitionedAt: string | null;
  jobberWebUri: string | null;
  // Ryan (2026-10-05): "is it possible to put the price of the quote on
  // the pill so I don't have to click into it?" -- only populated for a
  // native quote (getNativeQuotesForCustomer below sets it from this
  // app's own `quotes` table). A quote object built straight from
  // Jobber's GraphQL response (`client.quotes.nodes`, merged in around
  // line 2018) leaves these three fields off entirely -- that query was
  // never asked for a price -- so they come back `undefined` there, not
  // `null`. formatQuotePrice checks for both (2026-10-07 fix, see its
  // own comment -- Addison Nokels' Jobber-sourced quote was showing a
  // false "$0" before that). tierPriceRange covers a native 'tiered'
  // quote that hasn't had a tier accepted yet, so there's no single
  // priceTotal -- same Good/Better/Best range shown on the quote detail
  // page (app/(platform)/quotes/[id]/page.tsx).
  priceTotal?: number | string | null;
  pricingMode?: "flat" | "tiered" | null;
  tierPriceRange?: { min: number; max: number } | null;
};

type JobberInvoice = {
  id: string;
  invoiceNumber: string | number | null;
  subject: string | null;
  invoiceStatus: string | null;
  issuedDate: string | null;
  dueDate: string | null;
  receivedDate: string | null;
  total: number | string | null;
  jobberWebUri: string | null;
};

type JobberClient = {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  balance: number | string | null;
  createdAt: string | null;
  jobberWebUri: string | null;
  emails: JobberEmail[];
  phones: JobberPhone[];

  clientProperties: {
    nodes: JobberProperty[];
  } | null;

  jobs: {
    nodes: JobberJob[];
  } | null;

  quotes: {
    nodes: JobberQuote[];
  } | null;

  invoices: {
    nodes: JobberInvoice[];
  } | null;
};

type CustomerFinancials = {
  jobber_client_id: string;
  customer_name: string | null;
  invoice_count: number | string | null;
  lifetime_invoiced: number | string | null;
  lifetime_collected: number | string | null;
  outstanding_balance: number | string | null;
  average_invoice: number | string | null;
  first_invoice_date: string | null;
  latest_invoice_date: string | null;
};

type InvoiceCostBreakdown = {
  jobber_invoice_id: string;
  direct_cost: number | string;
  overhead_allocated: number | string;
  estimated_profit: number | string;
};

type AttributionCampaign = {
  id: string;
  name: string;
  alias: string | null;
  slug: string;
};

type AttributionLead = {
  id: string;
  source: string | null;
  status: string | null;
  created_at: string;
  campaign: AttributionCampaign | null;
};

type JobberPayment = {
  jobber_payment_id: string;
  jobber_invoice_id: string;
  amount: number | string;
  payment_date: string | null;
  payment_method: string | null;
  tip_amount: number | string | null;
  transaction_status: string | null;
};

// Actual money received (payment_date, method, tip) rather than what was
// billed — a cleaner, more literal "Payment History" than the existing
// Recent Invoices list below, which is about billing status (draft,
// awaiting payment, etc.) and comes straight from Jobber. Local table,
// synced by app/api/jobber/sync-payments — see that route and Revenue's
// use of the same table for the tip/processing-fee reporting this was
// originally built for.
async function getCustomerPayments(
  jobberClientId: string
): Promise<JobberPayment[]> {
  const { data, error } = await supabaseServer
    .from("jobber_payments")
    .select(
      "jobber_payment_id, jobber_invoice_id, amount, payment_date, payment_method, tip_amount, transaction_status"
    )
    .eq("jobber_client_id", jobberClientId)
    .order("payment_date", { ascending: false });

  if (error) {
    console.error("Customer payments query failed:", error.message);
    return [];
  }

  return (data ?? []) as JobberPayment[];
}

async function getAttributionLeads(
  email: string | null,
  phone: string | null
): Promise<AttributionLead[]> {
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone);

  if (!normalizedEmail && !normalizedPhone) {
    return [];
  }

  const { data, error } = await supabaseServer
    .from("leads")
    .select("id, email, phone, source, status, campaign_id, created_at")
    .order("created_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  const matches = data.filter((lead) => {
    const leadEmail = normalizeEmail(lead.email);
    const leadPhone = normalizePhone(lead.phone);

    return (
      (normalizedEmail && leadEmail === normalizedEmail) ||
      (normalizedPhone && leadPhone === normalizedPhone)
    );
  });

  if (matches.length === 0) {
    return [];
  }

  const campaignIds = Array.from(
    new Set(matches.map((lead) => lead.campaign_id).filter(Boolean))
  ) as string[];

  const campaignMap = new Map<string, AttributionCampaign>();

  if (campaignIds.length > 0) {
    const { data: campaigns } = await supabaseServer
      .from("campaigns")
      .select("id, name, alias, slug")
      .in("id", campaignIds);

    for (const campaign of (campaigns ?? []) as AttributionCampaign[]) {
      campaignMap.set(campaign.id, campaign);
    }
  }

  return matches.map((lead) => ({
    id: lead.id,
    source: lead.source,
    status: lead.status,
    created_at: lead.created_at,
    campaign: lead.campaign_id ? campaignMap.get(lead.campaign_id) ?? null : null,
  }));
}

// Every customer's details come from this app's own tables (2026-12-19,
// Jobber disconnect: Jobber-sourced customers used to be read live from
// Jobber's API, which also hid edits made here -- e.g. "Edit Name, Email
// & Phone" -- and would break once Jobber is cancelled). Originally the
// native-customer path (Tier 4). This builds the exact same JobberClient
// shape entirely from local tables instead: the `customers` row itself
// for identity/property, jobber_jobs/jobber_invoices (already this app's
// own read model for both native and Jobber-sourced records — see
// jobs/page.tsx and invoices/history/page.tsx) for Recent Jobs/Invoices.
// Quotes are left empty here — a native customer's quotes live in this
// app's own Quotes tool (/quotes), not Jobber's, and pulling those in
// too is follow-up work, not part of getting this page to render at all.
type LocalCustomerRow = {
  jobber_client_id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  current_balance: number | string | null;
  created_at: string | null;
};

type LocalJobRow = {
  jobber_job_id: string;
  job_number: string | null;
  title: string | null;
  job_status: string | null;
  job_type: string | null;
  total: number | string | null;
  end_at: string | null;
  completed_at: string | null;
  jobber_web_uri: string | null;
};

type LocalInvoiceRow = {
  jobber_invoice_id: string;
  invoice_number: string | null;
  subject: string | null;
  status: string | null;
  issue_date: string | null;
  due_date: string | null;
  total: number | string | null;
  jobber_web_uri: string | null;
};

async function getLocalClientView(id: string): Promise<{
  client: JobberClient | null;
  error: string | null;
}> {
  const [{ data: customerRow }, { data: jobRows }, { data: invoiceRows }] =
    await Promise.all([
      supabaseServer
        .from("customers")
        .select(
          "jobber_client_id, first_name, last_name, full_name, company_name, email, phone, address_line_1, address_line_2, city, state, postal_code, country, current_balance, created_at"
        )
        .eq("jobber_client_id", id)
        .maybeSingle(),
      supabaseServer
        .from("jobber_jobs")
        .select(
          "jobber_job_id, job_number, title, job_status, job_type, total, end_at, completed_at, jobber_web_uri"
        )
        .eq("jobber_client_id", id)
        .order("end_at", { ascending: false, nullsFirst: false })
        // Bumped to 50 alongside getJobberClient's jobs(first: 50) and
        // getNativeJobsForCustomer's limit below -- see that comment.
        .limit(50),
      supabaseServer
        .from("jobber_invoices")
        .select(
          "jobber_invoice_id, invoice_number, subject, status, issue_date, due_date, total, jobber_web_uri"
        )
        .eq("jobber_client_id", id)
        .order("issue_date", { ascending: false, nullsFirst: false })
        .limit(40),
    ]);

  if (!customerRow) {
    return { client: null, error: "This customer could not be found." };
  }

  const row = customerRow as LocalCustomerRow;

  const client: JobberClient = {
    id: row.jobber_client_id,
    name:
      row.full_name ||
      [row.first_name, row.last_name].filter(Boolean).join(" ") ||
      row.company_name ||
      null,
    firstName: row.first_name,
    lastName: row.last_name,
    companyName: row.company_name,
    balance: row.current_balance,
    createdAt: row.created_at,
    jobberWebUri: null,
    emails: row.email ? [{ address: row.email }] : [],
    phones: row.phone ? [{ number: row.phone }] : [],
    clientProperties: row.address_line_1
      ? {
          nodes: [
            {
              id: `${row.jobber_client_id}-property`,
              jobberWebUri: null,
              address: {
                street1: row.address_line_1,
                street2: row.address_line_2,
                city: row.city,
                province: row.state,
                postalCode: row.postal_code,
                country: row.country,
              },
            },
          ],
        }
      : { nodes: [] },
    jobs: {
      nodes: ((jobRows ?? []) as LocalJobRow[]).map((job) => ({
        id: job.jobber_job_id,
        jobNumber: job.job_number,
        title: job.title,
        jobStatus: job.job_status,
        jobType: job.job_type,
        total: job.total,
        startAt: null,
        endAt: job.end_at,
        completedAt: job.completed_at,
        jobberWebUri: job.jobber_web_uri,
      })),
    },
    quotes: { nodes: [] },
    invoices: {
      nodes: ((invoiceRows ?? []) as LocalInvoiceRow[]).map((invoice) => ({
        id: invoice.jobber_invoice_id,
        invoiceNumber: invoice.invoice_number,
        subject: invoice.subject,
        invoiceStatus: invoice.status,
        issuedDate: invoice.issue_date,
        dueDate: invoice.due_date,
        receivedDate: null,
        total: invoice.total,
        jobberWebUri: invoice.jobber_web_uri,
      })),
    },
  };

  return { client, error: null };
}

// Permanently-canceled status (migration 092) lives on `customers`
// regardless of whether this customer is otherwise Jobber-sourced or
// native -- fetched here as its own small query rather than threaded
// through getJobberClient/getLocalClientView above, since those two
// already branch on source and this flag doesn't need to.
type CancellationStatus = {
  permanentlyCanceledAt: string | null;
  permanentlyCanceledReason: string | null;
};

async function getCancellationStatus(id: string): Promise<CancellationStatus> {
  const { data } = await supabaseServer
    .from("customers")
    .select("permanently_canceled_at, permanently_canceled_reason")
    .eq("jobber_client_id", id)
    .maybeSingle();

  return {
    permanentlyCanceledAt: data?.permanently_canceled_at ?? null,
    permanentlyCanceledReason: data?.permanently_canceled_reason ?? null,
  };
}

type LocalNativeJobRow = {
  jobber_job_id: string;
  job_number: string | null;
  title: string | null;
  job_status: string | null;
  job_type: string | null;
  total: number | string | null;
  end_at: string | null;
  completed_at: string | null;
  jobber_web_uri: string | null;
};

// Ryan (2026-09-21): this used to filter on the "native-" id prefix
// instead of the `source` column, specifically to avoid double-counting
// a relabeled Jobber job that migration 067's cutover flipped to
// source='native' in place without changing its id shape -- those were
// still coming from the live client.jobs GraphQL query below, so
// pulling them in here too showed the same job twice (Ryan's report,
// 2026-09-20: "most of my jobs that are in Jobber are now showing 2
// open jobs instead of 1").
//
// That traded one bug for a worse one: every job flipped to native by
// the cutover still physically exists in Jobber (the cutover only
// relabeled our own copy -- it never told Jobber anything), and Jobber
// keeps computing its own jobStatus independently forever, completely
// disconnected from what actually happens in this app after cutover
// (our webhooks that used to sync completions back to Jobber were
// no-op'd). So any job we've taken ownership of kept showing Jobber's
// own stale, live status -- Ryan's report, 2026-09-21: Job #1205, a
// one-off completed months ago, still permanently showing "Late"
// because that's what Jobber itself still thinks, uninformed.
//
// Fixed properly now: this reads every job with source='native' for
// this customer (both kinds -- newly created here, and relabeled by the
// cutover), and mergeRecentJobs below dedupes by id against the live
// Jobber list, with this local copy always winning. Once a job is ours,
// its status comes from us, not from a Jobber record we stopped
// updating.
async function getNativeJobsForCustomer(
  jobberClientId: string
): Promise<JobberJob[]> {
  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select(
      "jobber_job_id, job_number, title, job_status, job_type, total, end_at, completed_at, jobber_web_uri"
    )
    .eq("jobber_client_id", jobberClientId)
    .eq("source", "native")
    .order("end_at", { ascending: false, nullsFirst: false })
    // Bumped to 50 -- see getJobberClient's jobs(first: 50) comment.
    .limit(50);

  if (error) {
    console.error("Native jobs for customer query failed:", error.message);
    return [];
  }

  return ((data ?? []) as LocalNativeJobRow[]).map((job) => ({
    id: job.jobber_job_id,
    jobNumber: job.job_number,
    title: job.title,
    jobStatus: job.job_status,
    jobType: job.job_type,
    total: job.total,
    startAt: null,
    endAt: job.end_at,
    completedAt: job.completed_at,
    jobberWebUri: job.jobber_web_uri,
  }));
}

// Merges the live-Jobber jobs list with this app's own local
// source='native' copy (see getNativeJobsForCustomer above) for the
// Recent Jobs list. Deduped by id, local always wins -- a job that's
// been flipped to native keeps the same id shape it had in Jobber, so
// it exists in both lists; the local copy is what's actually kept
// current post-cutover, so it's the one that should render.
function mergeRecentJobs(
  jobberJobs: JobberJob[],
  nativeJobs: JobberJob[]
): JobberJob[] {
  const nativeIds = new Set(nativeJobs.map((job) => job.id));
  const jobberOnly = jobberJobs.filter((job) => !nativeIds.has(job.id));

  function sortKey(job: JobberJob): string {
    return job.endAt || job.startAt || job.completedAt || "";
  }

  return [...jobberOnly, ...nativeJobs]
    .sort((a, b) => (sortKey(b) > sortKey(a) ? 1 : -1))
    .slice(0, 100);
}

async function getCustomerFinancials(
  jobberClientId: string
): Promise<CustomerFinancials | null> {
  const { data, error } = await supabaseServer
    .from("customer_financials")
    .select(
      `
        jobber_client_id,
        customer_name,
        invoice_count,
        lifetime_invoiced,
        lifetime_collected,
        outstanding_balance,
        average_invoice,
        first_invoice_date,
        latest_invoice_date
      `
    )
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (error) {
    console.error("Customer financial query failed:", error.message);
    return null;
  }

  return data as CustomerFinancials | null;
}

// Timeframe-scoped counterpart to lifetime_collected above -- for the
// Profitability panel's Amount Collected tile, which shares the panel's
// timeframe picker rather than always being all-time (Ryan, 2026-09-20).
// Sums jobber_payments.amount the same way lib/transactions.ts's own
// getTransactions() does for the Transactions report (payment_date range,
// no status filter) so this always agrees with what that report would
// show for the same customer/dates -- tip_amount is deliberately not
// included, same as there (tracked separately for payroll/tip
// attribution, not counted as collected revenue).
async function getCustomerAmountCollected(
  jobberClientId: string,
  startDate: string | null,
  endDate: string
): Promise<number> {
  let query = supabaseServer
    .from("jobber_payments")
    .select("amount, transaction_status")
    .eq("jobber_client_id", jobberClientId)
    .lte("payment_date", endDate);

  if (startDate) {
    query = query.gte("payment_date", startDate);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Customer amount collected query failed:", error.message);
    return 0;
  }

  // A payment Jobber marked REFUNDED no longer counts; a refund this app
  // mirrored is a negative row that nets against its payment.
  return (data ?? []).reduce((sum, row) => {
    const payment = row as { amount: number | string; transaction_status: string | null };
    return (
      sum + netCollectedAmount(toNumber(payment.amount), payment.transaction_status, isCollectedPayment)
    );
  }, 0);
}

async function getInvoiceCostBreakdowns(
  jobberClientId: string
): Promise<Map<string, InvoiceCostBreakdown>> {
  const { data, error } = await supabaseServer
    .from("invoice_cost_breakdown")
    .select("jobber_invoice_id, direct_cost, overhead_allocated, estimated_profit")
    .eq("jobber_client_id", jobberClientId);

  if (error) {
    console.error("Invoice cost breakdown query failed:", error.message);
    return new Map();
  }

  const rows = (data ?? []) as InvoiceCostBreakdown[];

  return new Map(rows.map((row) => [row.jobber_invoice_id, row]));
}

export type NativeInvoiceLineItem = {
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  details: string | null;
};

export type NativeInvoicePayment = {
  amount: number;
  tipAmount: number;
  paymentDate: string | null;
  status: string | null;
};

export type NativeInvoiceSummary = {
  invoiceId: string;
  invoiceNumber: string | null;
  status: string | null;
  total: number | null;
  dueDate: string | null;
  lineItems: NativeInvoiceLineItem[];
  payment: NativeInvoicePayment | null;
};

// Recent Invoices above only shows what's live in Jobber (client.invoices
// -- see getJobberClient), which never includes native invoices (see
// Invoiced History's own header comment for the full explanation). Ryan
// asked to be able to resend an invoice from the customer's own page,
// which only makes sense for native ones (a real Jobber invoice is
// resent from within Jobber itself) -- so this reads the same
// jobber_invoices mirror Invoiced History uses, filtered to this
// customer's synthetic "native-<uuid>" rows, and unwraps the uuid back
// out for the Resend button below.
//
// Also pulls line items + payment/tip info per invoice (batched, not
// N+1) so the "Native Invoices" section can expand each row into an
// actual view of the invoice -- previously this only listed the
// invoice number/total/status with a Resend button and nothing to
// click to actually see it (Ryan's report: "has an option to resend,
// but I can't click on it and see the invoice"). Payment/tip comes
// from the same jobber_payments mirror lib/payments.ts's
// mirrorNativeInvoicePayment writes (tip_amount included there as of
// the same fix), so this always agrees with what Timecards' tip
// attribution sees.
async function getNativeInvoicesForCustomer(
  jobberClientId: string
): Promise<NativeInvoiceSummary[]> {
  const { data, error } = await supabaseServer
    .from("jobber_invoices")
    .select("jobber_invoice_id, invoice_number, status, total, due_date")
    .eq("jobber_client_id", jobberClientId)
    .like("jobber_invoice_id", "native-%")
    .order("due_date", { ascending: false, nullsFirst: false });

  if (error) {
    console.error("Native invoices query failed:", error.message);
    return [];
  }

  const rows = data ?? [];

  if (rows.length === 0) return [];

  const invoiceIds = rows.map((row) =>
    (row.jobber_invoice_id as string).slice("native-".length)
  );
  const mirrorInvoiceIds = rows.map((row) => row.jobber_invoice_id as string);

  const [{ data: lineItemRows }, { data: paymentRows }] = await Promise.all([
    supabaseServer
      .from("invoice_line_items")
      .select("invoice_id, description, quantity, unit_price, line_total, details")
      .in("invoice_id", invoiceIds),
    supabaseServer
      .from("jobber_payments")
      .select("jobber_invoice_id, amount, tip_amount, payment_date, transaction_status")
      .in("jobber_invoice_id", mirrorInvoiceIds),
  ]);

  const lineItemsByInvoiceId = new Map<string, NativeInvoiceLineItem[]>();

  for (const row of lineItemRows ?? []) {
    const key = row.invoice_id as string;
    const list = lineItemsByInvoiceId.get(key) ?? [];

    list.push({
      description: row.description as string,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price),
      lineTotal: Number(row.line_total),
      details: row.details as string | null,
    });

    lineItemsByInvoiceId.set(key, list);
  }

  const paymentByMirrorId = new Map<string, NativeInvoicePayment>();

  for (const row of paymentRows ?? []) {
    paymentByMirrorId.set(row.jobber_invoice_id as string, {
      amount: Number(row.amount),
      tipAmount: Number(row.tip_amount ?? 0),
      paymentDate: row.payment_date as string | null,
      status: row.transaction_status as string | null,
    });
  }

  return rows.map((row) => {
    const mirrorInvoiceId = row.jobber_invoice_id as string;
    const invoiceId = mirrorInvoiceId.slice("native-".length);

    return {
      invoiceId,
      invoiceNumber: row.invoice_number as string | null,
      status: row.status as string | null,
      total: row.total === null ? null : Number(row.total),
      dueDate: row.due_date as string | null,
      lineItems: lineItemsByInvoiceId.get(invoiceId) ?? [],
      payment: paymentByMirrorId.get(mirrorInvoiceId) ?? null,
    };
  });
}

type LocalNativeQuoteRow = {
  id: string;
  quote_number: string | null;
  status: string | null;
  expires_at: string | null;
  service_category: string | null;
  description: string | null;
  created_at: string | null;
  responded_at: string | null;
  price_total: number | string | null;
  pricing_mode: string | null;
};

// Ryan (2026-09-22): the native `quotes` table (built for the on-site
// quote-send/accept/decline feature) was never wired into this page's
// Past Quotes list -- getLocalClientView below hardcodes an empty
// `quotes.nodes` array outright, and getJobberClient's live `quotes`
// field (correction, 2026-10-07: this one IS live, see the `quotes`
// merge point further down) obviously never carries anything created
// only in this app. So no quote created through this app's own Quotes
// tool has ever shown up here, for any customer, Jobber-id or
// native-id alike. This fetches them directly and maps them into the
// same JobberQuote shape the Past Quotes JSX already renders, using an
// internal /quotes/[id] link in place of a jobberWebUri (there isn't
// one -- these were never in Jobber).
async function getNativeQuotesForCustomer(
  jobberClientId: string
): Promise<JobberQuote[]> {
  const { data, error } = await supabaseServer
    .from("quotes")
    .select(
      "id, quote_number, status, expires_at, service_category, description, created_at, responded_at, price_total, pricing_mode"
    )
    .eq("customer_id", jobberClientId)
    .order("created_at", { ascending: false, nullsFirst: false })
    .limit(50);

  if (error) {
    console.error("Native quotes for customer query failed:", error.message);
    return [];
  }

  const rows = (data ?? []) as LocalNativeQuoteRow[];

  // Good/Better/Best tiered quotes have no single price_total until a
  // tier is accepted (see lib/quotes.ts's PricingMode comment) -- same
  // situation the quote detail page handles by showing a min-max range
  // across quote_tiers instead. Batched once for every tiered/unpriced
  // quote on this customer rather than per-row.
  const tieredIdsNeedingRange = rows
    .filter((quote) => quote.pricing_mode === "tiered" && quote.price_total === null)
    .map((quote) => quote.id);

  const tierRangeByQuoteId = new Map<string, { min: number; max: number }>();

  if (tieredIdsNeedingRange.length > 0) {
    const { data: tierRows, error: tierError } = await supabaseServer
      .from("quote_tiers")
      .select("quote_id, price")
      .in("quote_id", tieredIdsNeedingRange);

    if (tierError) {
      console.error("Quote tiers lookup for customer failed:", tierError.message);
    } else {
      for (const tier of (tierRows ?? []) as { quote_id: string; price: number | string }[]) {
        const price = Number(tier.price);
        const existing = tierRangeByQuoteId.get(tier.quote_id);
        tierRangeByQuoteId.set(
          tier.quote_id,
          existing
            ? { min: Math.min(existing.min, price), max: Math.max(existing.max, price) }
            : { min: price, max: price }
        );
      }
    }
  }

  return rows.map((quote) => {
    const status = isQuoteStatus(quote.status) ? quote.status : "draft";
    const displayStatus = computeDisplayStatus(status, quote.expires_at);
    const pricingMode = quote.pricing_mode === "tiered" ? "tiered" : "flat";

    return {
      id: quote.id,
      quoteNumber: quote.quote_number,
      // Ryan (2026-09-22): description is staff-typed freeform text (can
      // run to a full paragraph -- e.g. an entire customer-facing
      // message) and blew out the whole page's width sitting in this
      // single-line title spot. service_category is the short
      // categorical label ("Initial Full Cleaning") every other pill on
      // this page already uses -- title is left blank rather than
      // falling back to description if it's ever missing, so this can't
      // regress the same way again.
      title: quote.service_category,
      quoteStatus: displayStatus,
      createdAt: quote.created_at,
      transitionedAt: quote.responded_at,
      priceTotal: quote.price_total,
      pricingMode,
      tierPriceRange: tierRangeByQuoteId.get(quote.id) ?? null,
      jobberWebUri: `/quotes/${quote.id}`,
    };
  });
}

// Ryan (2026-10-08): "I would like to have the pricing at some point in
// case someone reaches out in the future and we don't have jobber
// anymore." jobber_quote_price_archive (migration 091) is a permanent
// copy of Jobber's own amounts.total for every quote, backfilled via
// app/api/jobber/backfill-quote-prices/route.ts -- this looks up
// whichever of this customer's Jobber-sourced quote ids (at most 40,
// see client.quotes.nodes above) have an archived price. Empty input
// short-circuits rather than sending `.in("jobber_quote_id", [])`,
// which Supabase would otherwise happily run as a real (always-empty)
// query.
async function getArchivedJobberQuotePrices(
  jobberQuoteIds: string[]
): Promise<Map<string, number>> {
  if (jobberQuoteIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabaseServer
    .from("jobber_quote_price_archive")
    .select("jobber_quote_id, total")
    .in("jobber_quote_id", jobberQuoteIds);

  if (error) {
    console.error("Quote price archive lookup failed:", error.message);
    return new Map();
  }

  return new Map(
    (data ?? []).map((row) => [
      row.jobber_quote_id as string,
      Number(row.total),
    ])
  );
}

type CustomerProfile = {
  turf_size_sqft: number | string | null;
  turf_size_range: string | null;
  gate_code: string | null;
  pet_count: number | string | null;
  pet_names: string | null;
  odor_level: string | null;
  subscription_plan: string | null;
  service_instructions: string | null;
  notes: string | null;
  current_property_id: string | null;
  referral_source: string | null;
  referred_by_customer_id: string | null;
  referral_campaign_id: string | null;
  gallery_consent: boolean;
  notifications_opted_out: boolean;
};

async function getCustomerProfile(
  jobberClientId: string
): Promise<CustomerProfile | null> {
  const { data, error } = await supabaseServer
    .from("customers")
    .select(
      `
        turf_size_sqft,
        turf_size_range,
        gate_code,
        pet_count,
        pet_names,
        odor_level,
        subscription_plan,
        service_instructions,
        notes,
        current_property_id,
        referral_source,
        referred_by_customer_id,
        referral_campaign_id,
        gallery_consent,
        notifications_opted_out
      `
    )
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (error) {
    console.error("Customer profile query failed:", error.message);
    return null;
  }

  return data as CustomerProfile | null;
}

type ReferralCustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
};

function referralCustomerDisplayName(row: ReferralCustomerRow): string {
  return (
    row.full_name ||
    [row.first_name, row.last_name].filter(Boolean).join(" ") ||
    row.company_name ||
    "Unnamed Customer"
  );
}

// Picker data for the Referral Source field (see
// app/components/ReferralSourceField.tsx) -- same shape
// app/(platform)/customers/new/page.tsx builds for the New Customer
// form, minus the customer being edited (can't refer themselves).
async function getReferralPickerData(excludeJobberClientId: string): Promise<{
  customers: ReferralPickerCustomer[];
  campaigns: ReferralQrCampaign[];
  options: ReferralSourceOption[];
}> {
  const [{ data: customersData }, { data: campaignsData }, options] = await Promise.all([
    fetchAllCustomers<ReferralCustomerRow>(
      "jobber_client_id, full_name, first_name, last_name, company_name"
    ),
    supabaseServer
      .from("campaigns")
      .select("id, name, alias")
      .eq("channel", "qr")
      .order("name", { ascending: true }),
    listActiveReferralSources(),
  ]);

  const customers: ReferralPickerCustomer[] = customersData
    .filter((row) => row.jobber_client_id !== excludeJobberClientId)
    .map((row) => ({
      id: row.jobber_client_id,
      name: referralCustomerDisplayName(row),
    }));

  const campaigns: ReferralQrCampaign[] = (
    (campaignsData ?? []) as { id: string; name: string; alias: string | null }[]
  ).map((row) => ({
    id: row.id,
    label: row.alias ?? row.name,
  }));

  return { customers, campaigns, options };
}

function decimalHoursToHMM(decimalHours: number): string {
  if (!decimalHours) {
    return "";
  }

  const totalMinutes = Math.round(decimalHours * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

function formatVisitDateTime(value: string | null): string {
  if (!value) {
    return "Not scheduled";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not scheduled";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    ...timeParts(value),
  }).format(date);
}

// Separate from formatVisitDateTime (used everywhere else on this page)
// specifically to include the year -- Contact History can span well
// over a year of back-and-forth, and "Sep 4, 4:43 PM" with no year looks
// deceptively recent for something from a year ago.
function formatContactHistoryTimestamp(value: string | null): string {
  if (!value) {
    return "Unknown date";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function contactChannelLabel(channel: ContactHistoryEntry["channel"]): string {
  switch (channel) {
    case "email":
      return "Email";
    case "sms":
      return "Text";
    case "call":
      return "Call";
    case "chat":
      return "Chat";
    default:
      return channel;
  }
}

function visitStatusBadge(status: string | null): string {
  const normalized = (status ?? "").toUpperCase();

  if (normalized === "COMPLETED") {
    return "bg-green-100 text-green-800";
  }

  if (normalized === "LATE") {
    return "bg-red-100 text-red-800";
  }

  if (normalized === "UPCOMING") {
    return "bg-blue-100 text-blue-800";
  }

  return "bg-gray-100 text-gray-700";
}

function formatStatus(value: string | null): string {
  if (!value) {
    return "Unknown";
  }

  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function statusClasses(status: string | null): string {
  const normalized = (status ?? "").toUpperCase();

  if (
    normalized.includes("PAID") ||
    normalized.includes("APPROVED") ||
    normalized.includes("COMPLETED") ||
    normalized.includes("ACTIVE")
  ) {
    return "bg-green-100 text-green-800";
  }

  if (
    normalized.includes("DRAFT") ||
    normalized.includes("PENDING") ||
    normalized.includes("AWAITING")
  ) {
    return "bg-yellow-100 text-yellow-800";
  }

  if (
    normalized.includes("CANCEL") ||
    normalized.includes("DECLINED") ||
    normalized.includes("OVERDUE")
  ) {
    return "bg-red-100 text-red-800";
  }

  return "bg-gray-100 text-gray-700";
}

// Ryan (2026-10-05): "is it possible to put the price of the quote on
// the pill so I don't have to click into it?" -- same flat vs. tiered
// display rule as the quote detail page (app/(platform)/quotes/[id]/page.tsx):
// a flat quote always has a price_total; a tiered quote shows that same
// single price once a tier's been accepted, and a Good/Better/Best
// range from quote_tiers before that.
//
// Ryan (2026-10-07): "Addison Nokels shows $0" -- turned out not every
// quote in this list is a native row. The `quotes` array this feeds
// from is `[...client.quotes.nodes, ...nativeQuotesForCustomer]`
// (see around line 2018) -- client.quotes.nodes comes straight back
// from Jobber's own GraphQL API (getJobberClient's `quotes(first: 40)`
// query above), which was only ever asked for id/quoteNumber/title/
// quoteStatus/createdAt/transitionedAt/jobberWebUri, no price field.
// So a Jobber-sourced quote has `priceTotal: undefined`, not `null` --
// `undefined !== null` is true in JS, so this used to fall through to
// formatCurrency(undefined), which toNumber() (lib/format.ts) coerces
// to 0 -- a confident, wrong "$0" for a quote we genuinely have no
// price data for via this path, rather than just showing nothing.
// Checking for both null and undefined is what actually means "we
// don't have a usable price," matching how the rest of this function
// already treats missing data.
function formatQuotePrice(quote: JobberQuote): string | null {
  if (quote.priceTotal !== null && quote.priceTotal !== undefined) {
    return formatCurrency(quote.priceTotal);
  }

  if (quote.pricingMode === "tiered" && quote.tierPriceRange) {
    const { min, max } = quote.tierPriceRange;
    return min === max
      ? formatCurrency(min)
      : `${formatCurrency(min)}–${formatCurrency(max)}`;
  }

  return null;
}

function VisitCostForm({
  visit,
  materialsList,
  equipmentList,
  visitUsageMap,
  visitEquipmentUsageSet,
  pageEquipmentIds,
}: {
  visit: CustomerVisit;
  materialsList: MaterialOption[];
  equipmentList: EquipmentOption[];
  visitUsageMap: Map<string, number>;
  visitEquipmentUsageSet: Set<string>;
  pageEquipmentIds: string;
}) {
  if (materialsList.length === 0) {
    return null;
  }

  return (
    <form action={saveVisitCosts} className="space-y-3">
      <input
        type="hidden"
        name="page_visit_ids"
        value={visit.jobber_visit_id}
      />
      <input
        type="hidden"
        name="page_equipment_ids"
        value={pageEquipmentIds}
      />

      <div className="grid grid-cols-2 gap-2">
        {materialsList.map((material) => {
          const isTime = material.unit_label.toLowerCase() === "hour";
          const raw =
            visitUsageMap.get(`${visit.jobber_visit_id}:${material.id}`) ||
            0;

          return (
            <label key={material.id} className="block">
              <span className="text-[10px] font-bold text-[#9c7a20]">
                {material.name}
              </span>
              <input
                type={isTime ? "text" : "number"}
                inputMode={isTime ? "text" : "decimal"}
                step={isTime ? undefined : "0.01"}
                min={isTime ? undefined : "0"}
                pattern={isTime ? "[0-9]{1,2}:[0-5][0-9]" : undefined}
                name={`usage[${visit.jobber_visit_id}][${material.id}]`}
                defaultValue={
                  isTime ? decimalHoursToHMM(raw) : raw || ""
                }
                placeholder={isTime ? "1:30" : "0"}
                className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-2 py-1.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              />
            </label>
          );
        })}
      </div>

      {equipmentList.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {equipmentList.map((item) => {
            const checked = visitEquipmentUsageSet.has(
              `${visit.jobber_visit_id}:${item.id}`
            );

            return (
              <label
                key={item.id}
                className="flex items-center gap-1.5 rounded-lg bg-[#f7f6f1] px-2 py-1.5"
              >
                <input
                  type="checkbox"
                  name={`equipment[${visit.jobber_visit_id}][${item.id}]`}
                  value="1"
                  defaultChecked={checked}
                  className="h-4 w-4 rounded border-[#d9d4c6] text-[#174734] focus:ring-[#d4af37]"
                />
                <span className="text-xs font-semibold">{item.name}</span>
              </label>
            );
          })}
        </div>
      )}

      <button
        type="submit"
        className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246]"
      >
        Save Changes
      </button>
    </form>
  );
}

function VisitCostBreakdownSection({
  breakdown,
}: {
  breakdown: VisitCostBreakdown | undefined;
}) {
  const hasAnything =
    !!breakdown &&
    (breakdown.laborLines.length > 0 ||
      breakdown.materialLines.length > 0 ||
      breakdown.equipmentLines.length > 0 ||
      breakdown.overheadLines.length > 0 ||
      breakdown.processingFeeTotal > 0);

  if (!breakdown || !hasAnything) {
    return (
      <p className="text-xs text-[#6b705c]">
        No costs logged for this visit yet.
      </p>
    );
  }

  const total =
    breakdown.laborTotal +
    breakdown.materialTotal +
    breakdown.equipmentTotal +
    breakdown.overheadTotal +
    breakdown.processingFeeTotal;

  return (
    <div className="space-y-3 text-sm">
      {breakdown.laborLines.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
            Labor
          </p>
          <div className="mt-1 space-y-1">
            {breakdown.laborLines.map((line, index) => (
              <div
                key={`${line.label}-${index}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-[#6b705c]">
                  {line.label}
                  {" — "}
                  {line.unitLabel.toLowerCase() === "hour"
                    ? formatDurationMinutes(line.quantity * 60) ??
                      `${line.quantity} ${line.unitLabel}`
                    : `${line.quantity} ${line.unitLabel}`}
                </span>
                <span className="shrink-0 font-semibold">
                  {formatCurrencyPrecise(line.cost)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {breakdown.materialLines.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
            Materials
          </p>
          <div className="mt-1 space-y-1">
            {breakdown.materialLines.map((line, index) => (
              <div
                key={`${line.label}-${index}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-[#6b705c]">
                  {line.label} — {line.quantity} {line.unitLabel}
                </span>
                <span className="shrink-0 font-semibold">
                  {formatCurrencyPrecise(line.cost)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {breakdown.equipmentLines.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
            Equipment Used
          </p>
          <div className="mt-1 space-y-1">
            {breakdown.equipmentLines.map((line, index) => (
              <div
                key={`${line.label}-${index}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-[#6b705c]">{line.label}</span>
                <span className="shrink-0 font-semibold">
                  {formatCurrencyPrecise(line.cost)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {breakdown.overheadLines.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
            Overhead
          </p>
          <p className="mt-0.5 text-[11px] text-[#9c9684]">
            This job&apos;s share of recurring/amortized costs (insurance,
            software, etc.) for the month -- see Job Costing Overhead Pool
            for the full monthly figures.
          </p>
          <div className="mt-1 space-y-1">
            {breakdown.overheadLines.map((line, index) => (
              <div
                key={`${line.label}-${index}`}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-[#6b705c]">{line.label}</span>
                <span className="shrink-0 font-semibold">
                  {formatCurrencyPrecise(line.cost)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {breakdown.processingFeeTotal > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
            Processing Fee
          </p>
          <p className="mt-0.5 text-[11px] text-[#9c9684]">
            This job&apos;s own card processing fee, already a real
            expense -- see Job Costing Analytics for how this is traced.
          </p>
          <div className="mt-1 space-y-1">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#6b705c]">Processing fee</span>
              <span className="shrink-0 font-semibold">
                {formatCurrencyPrecise(breakdown.processingFeeTotal)}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-[#f0eee6] pt-2">
        <span className="text-xs font-bold text-[#174734]">Visit Total</span>
        <span className="text-sm font-bold text-[#174734]">
          {formatCurrencyPrecise(total)}
        </span>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "warn";
}) {
  const color =
    tone === "good"
      ? "text-green-700"
      : tone === "warn"
        ? "text-red-600"
        : "text-[#174734]";

  return (
    <div className="rounded-2xl bg-white p-3 text-center shadow">
      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#9c7a20]">
        {label}
      </p>
      <p className={`mt-1 text-2xl font-extrabold ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-[#6b705c]">{sub}</p>}
    </div>
  );
}

function formatMinutesShort(minutes: number | null): string {
  if (!minutes || minutes <= 0) return "-";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

const CUSTOMER_TABS = [
  { key: "overview", label: "Overview" },
  { key: "visits", label: "Visits" },
  { key: "invoices", label: "Invoices and payments" },
  { key: "messages", label: "Messages" },
  { key: "property", label: "Property and notes" },
  { key: "jobs", label: "Jobs and quotes" },
  { key: "settings", label: "Settings" },
] as const;

type CustomerTab = (typeof CUSTOMER_TABS)[number]["key"];

function isCustomerTab(value: string | undefined): value is CustomerTab {
  return CUSTOMER_TABS.some((tab) => tab.key === value);
}

// Keeps every other query param (profit range, page numbers, filters) so
// switching tabs does not reset what the person was looking at.
function customerTabHref(
  customerId: string,
  params: Record<string, string | undefined>,
  tab: CustomerTab
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab" || key === "show" || !value) continue;
    query.set(key, value);
  }
  if (tab !== "overview") query.set("tab", tab);
  const text = query.toString();
  return `/customers/${encodeURIComponent(customerId)}${text ? `?${text}` : ""}`;
}

export default async function CustomerDetailPage({
  params,
  searchParams,
}: CustomerDetailPageProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);

  const {
    profitRange,
    marginTarget,
    visitsPage,
    upcomingVisitsPage,
    paymentsPage,
    invoicesPage,
    jobsPage,
    quotesPage,
    tab: tabParam,
    show: showParam,
  } = await searchParams;
  const tab: CustomerTab = isCustomerTab(tabParam) ? tabParam : "overview";
  const visitFilter: VisitFilter = isVisitFilter(showParam) ? showParam : "all";
  const profitTimeframe: ProfitTimeframe = isProfitTimeframe(profitRange)
    ? profitRange
    : "since-tracking";
  const profitTimeframeLabel =
    PROFIT_TIMEFRAME_OPTIONS.find((option) => option.value === profitTimeframe)
      ?.label ?? "";
  const { startDate: profitStartDate, endDate: profitEndDate } =
    getProfitDateRange(profitTimeframe);
  const targetMarginPct = isMarginTargetOption(marginTarget)
    ? Number(marginTarget)
    : DEFAULT_MARGIN_TARGET_PCT;
  // Passed to every <Pagination> below so paging one list's href keeps
  // every other list's current page (and the Profitability panel's own
  // profitRange/marginTarget) intact -- each Pagination only overwrites
  // its own paramName on top of this.
  const currentSearchParams = {
    profitRange,
    marginTarget,
    visitsPage,
    upcomingVisitsPage,
    paymentsPage,
    invoicesPage,
    jobsPage,
    quotesPage,
    tab: tabParam,
    show: showParam,
  };

  // Speed (2026-12-21): reads that don't depend on anything else start
  // here, alongside the big batch below, instead of one after another
  // further down the page. Each is awaited where it was before.
  const todayPhoenixEarly =
    toPhoenixDateString(new Date().toISOString()) ?? PROFIT_TRACKING_START_DATE;
  const trackingSummaryEarly =
    profitTimeframe === "since-tracking"
      ? null
      : startEarly(
          getCustomerJobCostingSummary(decodedId, PROFIT_TRACKING_START_DATE, todayPhoenixEarly)
        );
  const visitLinksAndInvoiceRowsEarly = startEarly(
    Promise.all([getClientVisitLinks(decodedId), getClientInvoiceRows(decodedId)])
  );
  const reminderRulesAndRatingsEarly = startEarly(
    Promise.all([
      supabaseServer.from("visit_reminder_rules").select("days_before").eq("enabled", true),
      supabaseServer
        .from("invoice_ratings")
        .select("score, invoice_number, created_at")
        .eq("jobber_client_id", decodedId)
        .order("created_at", { ascending: false })
        .limit(3),
    ])
  );
  const tagsEarly = startEarly(Promise.all([fetchTagsByClient([decodedId]), listAllTags()]));
  const holdsEarly = startEarly(
    Promise.all([listHoldsForClient(decodedId), listRecurringNativeJobsForClient(decodedId)])
  );
  const bounceEarly = startEarly(
    supabaseServer
      .from("customers")
      .select("email_bounced_at, email_bounce_reason")
      .eq("jobber_client_id", decodedId)
      .maybeSingle()
  );
  const notificationPrefsEarly = startEarly(loadNotificationPrefs([decodedId]));
  const reviewEarly = startEarly(Promise.all([loadReviewStatus(decodedId), reviewLink(), getBusiness()]));

  const [
    { client, error },
    financials,
    profile,
    profitSummary,
    amountCollectedForTimeframe,
    invoiceCosts,
    materialsList,
    equipmentList,
    pastVisits,
    nextVisit,
    upcomingVisits,
    visitNoteGroups,
    jobberJobNotes,
    payments,
    autopayPaymentMethod,
    contactHistory,
    additionalContacts,
    additionalAddresses,
    nativeInvoices,
    referralPickerData,
    nativeJobsForCustomer,
    nativeQuotesForCustomer,
    cancellationStatus,
  ] = await Promise.all([
    getLocalClientView(decodedId),
    getCustomerFinancials(decodedId),
    getCustomerProfile(decodedId),
    getCustomerJobCostingSummary(decodedId, profitStartDate, profitEndDate),
    getCustomerAmountCollected(decodedId, profitStartDate, profitEndDate),
    getInvoiceCostBreakdowns(decodedId),
    getMaterialsList(),
    getEquipmentList(),
    getPastVisits(decodedId),
    getNextVisit(decodedId),
    getUpcomingVisits(decodedId),
    getVisitNotesForClient(decodedId),
    getJobberJobNotesForClient(decodedId),
    getCustomerPayments(decodedId),
    getPaymentMethodByClientId(decodedId),
    getContactHistoryForCustomer(decodedId),
    listContactsForCustomer(decodedId),
    listAddressesForCustomer(decodedId),
    getNativeInvoicesForCustomer(decodedId),
    getReferralPickerData(decodedId),
    getNativeJobsForCustomer(decodedId),
    getNativeQuotesForCustomer(decodedId),
    getCancellationStatus(decodedId),
  ]);

  const referredByCustomer = profile?.referred_by_customer_id
    ? referralPickerData.customers.find(
        (c) => c.id === profile.referred_by_customer_id
      ) ?? null
    : null;

  // Gates the Edit/Delete controls on each visit note below (Ryan's
  // explicit "at the admin level" request) -- a manager or staff member
  // can still add notes/photos via AddVisitNoteForm above, just not
  // rewrite or remove one after the fact.
  const currentUser = await getCurrentUser();
  const isAdmin = currentUser?.role === "admin";
  const canRefund = currentUser?.role === "admin" || currentUser?.role === "manager";

  if (!client) {
    return (
      <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
        <div className="mx-auto max-w-[1800px]">
          <section className="rounded-2xl bg-white p-4 shadow sm:p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#9c7a20]">
              Customer Profile
            </p>

            <h1 className="mt-3 text-3xl font-bold">
              Customer could not be loaded
            </h1>

            <p className="mt-4 text-[#6b705c]">
              {error ??
                "This customer could not be found."}
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/customers"
                className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white"
              >
                Back to Customers
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const email = client.emails?.[0]?.address ?? null;
  const phone = client.phones?.[0]?.number ?? null;
  const callNumbers: CallNumber[] = [
    ...(phone ? [{ contactId: null, name: client.name || "Customer", phone }] : []),
    ...additionalContacts.flatMap((c) =>
      c.phone ? [{ contactId: c.id, name: c.contactName || c.label || "Extra number", phone: c.phone }] : []
    ),
  ];

  // Reads that need the first batch's results, started together.
  const attributionLeadsEarly = startEarly(getAttributionLeads(email, phone));
  const archivedQuotePricesEarly = startEarly(
    getArchivedJobberQuotePrices((client.quotes?.nodes ?? []).map((quote) => quote.id))
  );
  const visitFinancialsEarly = startEarly(
    loadVisitFinancials({
      visits: [...pastVisits, ...(nextVisit ? [nextVisit] : [])],
      customerId: decodedId,
      materialsList,
      equipmentList,
    })
  );
  const voicemailTranscriptsEarly = startEarly(
    loadVoicemailTranscripts(
      contactHistory.filter((entry) => entry.relatedType === "voicemail").map((entry) => entry.relatedId)
    )
  );
  const sentReminderDaysEarly = startEarly(
    (async (): Promise<number[]> => {
      if (!nextVisit) return [];
      const { data } = await supabaseServer
        .from("visit_reminders_sent")
        .select("days_before")
        .eq("jobber_visit_id", nextVisit.jobber_visit_id);
      return (data ?? []).map((row) => Number(row.days_before));
    })()
  );

  const attributionLeads = await attributionLeadsEarly;

  const properties = client.clientProperties?.nodes ?? [];
  // For a native customer, getLocalClientView's own job query already
  // covers every native job (no source filter) -- merging would just
  // duplicate them. For an ordinary Jobber-sourced customer, client.jobs
  // only ever reflects what's actually in Jobber, so native jobs need to
  // be merged in separately (see getNativeJobsForCustomer above).
  const jobs = isNativeId(decodedId)
    ? client.jobs?.nodes ?? []
    : mergeRecentJobs(client.jobs?.nodes ?? [], nativeJobsForCustomer);
  // Ryan (2026-09-17): wanted Open Jobs surfaced near the top instead of
  // buried at the bottom of Recent Jobs. Same "archived" check jobs/page.tsx
  // already uses (job_status is upper-snake-case from Jobber or lowercase
  // for a native job -- .toUpperCase().includes keeps both working) run
  // over the wider `jobs` fetch above so a currently-open job with an old
  // or null end date isn't missed just because Recent Jobs is paginated
  // and only shows one page at a time.
  const openJobs = jobs.filter(
    (job) => !(job.jobStatus ?? "").toUpperCase().includes("ARCHIVED")
  );
  // Ryan (2026-09-22): for a native customer, getLocalClientView doesn't
  // query Jobber at all, it just hardcodes an empty array here. For an
  // ordinary Jobber-synced customer, client.quotes is live and real
  // (getJobberClient's quotes(first: 40) query above) -- confirmed the
  // hard way on 2026-10-07 when Addison Nokels' real Jobber quote showed
  // a false "$0" because this array's objects never carried a price.
  // Native quotes (created via this app's own Quotes tool) are a wholly
  // separate, never-overlapping data source, so this is a straight merge
  // with no dedup needed (compare to combinedInvoices below, where a
  // native invoice IS a Jobber invoice's mirror and has to be excluded
  // from the Jobber list).
  //
  // Ryan (2026-10-08): "I would like to have the pricing at some point
  // in case someone reaches out in the future and we don't have jobber
  // anymore." jobber_quote_price_archive (migration 091, backfilled via
  // app/api/jobber/backfill-quote-prices/route.ts) is a permanent copy
  // of Jobber's amounts.total for every quote -- this attaches it onto
  // each Jobber-sourced quote object here so the price keeps showing on
  // the pill even if Jobber access is ever lost later. Native quotes
  // already carry their own real price_total and never need this.
  const jobberSourcedQuotes = client.quotes?.nodes ?? [];
  const archivedQuotePricesById = await archivedQuotePricesEarly;
  const jobberQuotesWithArchivedPrice = jobberSourcedQuotes.map((quote) => ({
    ...quote,
    priceTotal: archivedQuotePricesById.get(quote.id) ?? quote.priceTotal ?? null,
  }));
  const quotes = [...jobberQuotesWithArchivedPrice, ...nativeQuotesForCustomer].sort(
    (a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  );
  const invoices = client.invoices?.nodes ?? [];

  // Ryan (2026-09-21): "Recent Invoices" (from Jobber) and "Native
  // Invoices" (created directly in this app) used to be two separate
  // sections with two separate pagination params -- combined into one
  // list here. For a native customer, getLocalClientView's own
  // `invoices` query already returns every invoice for that client
  // (native ones included, since it only filters by jobber_client_id,
  // not by id prefix), so without this dedupe a native customer's own
  // native invoices would show up twice -- once in each old section.
  // nativeInvoices' `invoiceId` is the mirror id with "native-" already
  // stripped off (see getNativeInvoicesForCustomer below), so it's
  // added back here to match the `native-<uuid>` shape `invoices[].id`
  // uses.
  const nativeInvoiceIds = new Set(
    nativeInvoices.map((invoice) => `native-${invoice.invoiceId}`)
  );
  const jobberOnlyInvoices = invoices.filter(
    (invoice) => !nativeInvoiceIds.has(invoice.id)
  );
  const combinedInvoices = [
    ...jobberOnlyInvoices.map((invoice) => ({
      kind: "jobber" as const,
      sortDate: invoice.issuedDate ?? "",
      invoice,
    })),
    ...nativeInvoices.map((invoice) => ({
      kind: "native" as const,
      sortDate: invoice.dueDate ?? "",
      invoice,
    })),
  ].sort((a, b) => (b.sortDate > a.sortDate ? 1 : -1));

  // Paginated views for the six "recent stuff" lists below (Past
  // Visits, Upcoming Visits, Payment History, Invoices, Recent Jobs,
  // Recent Quotes) -- see LIST_PAGE_SIZE/paginateList above. The
  // underlying arrays (pastVisits, upcomingVisits, payments,
  // combinedInvoices, jobs, quotes) stay full/unsliced since other code
  // below -- visit usage maps, the payment-to-invoice lookups in
  // Payment History, noteableVisits -- needs every row, not just the
  // current page.
  const pastVisitsPagination = paginateList(pastVisits, visitsPage);
  const upcomingVisitsPagination = paginateList(
    upcomingVisits,
    upcomingVisitsPage
  );
  const paymentsPagination = paginateList(payments, paymentsPage);
  const invoicesPagination = paginateList(combinedInvoices, invoicesPage);
  const jobsPagination = paginateList(jobs, jobsPage);
  const quotesPagination = paginateList(quotes, quotesPage);

  const {
    usageMap: visitUsageMap,
    equipmentUsageSet: visitEquipmentUsageSet,
    displayTotalMap: visitDisplayTotalMap,
    breakdownMap: visitCostBreakdownMap,
    displayDurationMap: visitDisplayDurationMap,
    assignedNamesMap: visitAssignedNamesMap,
  } = await visitFinancialsEarly;

  const pageEquipmentIds = equipmentList.map((item) => item.id).join(",");

  // Visit picker for the "Add Visit Note" form — most recent first, next
  // visit included (a crew member might jot a note before the visit even
  // starts, e.g. "customer asked to skip the side gate this time"). Label
  // is formatted here (server-side) rather than handed to the client
  // component as raw start_at + a formatter function — functions can't
  // cross the Server-to-Client Component boundary.
  const noteableVisits = [...(nextVisit ? [nextVisit] : []), ...pastVisits].map(
    (visit) => ({
      jobber_visit_id: visit.jobber_visit_id,
      label: `${formatVisitDateTime(visit.start_at)}${
        visit.title ? ` — ${visit.title}` : ""
      }`,
    })
  );

  const lifetimeCollected = toNumber(financials?.lifetime_collected);
  const estimatedProfit = profitSummary.profit;
  const profitMarginPct = profitSummary.marginPct;
  const targetPricePerInvoice = computeTargetPricePerInvoice(
    profitSummary,
    targetMarginPct
  );
  const meetsProfitTarget =
    profitMarginPct !== null && profitMarginPct >= targetMarginPct;

  // ---- KPI strip, tabs and Visits tab (customer page redesign) ----
  // Profit and margin figures only count visits since Aug 2026, when cost
  // tracking began, regardless of what the Profitability picker shows.
  const todayPhoenix = todayPhoenixEarly;
  const trackingSummary = trackingSummaryEarly ? await trackingSummaryEarly : profitSummary;

  const [clientVisitLinks, clientInvoiceRows] = await visitLinksAndInvoiceRowsEarly;
  const visitInvoiceMatches = linkVisitsToInvoices(clientVisitLinks, clientInvoiceRows, todayPhoenix);
  const invoiceRowById = new Map(
    clientInvoiceRows.map((row) => [row.jobber_invoice_id, row])
  );

  const collectedByInvoice = new Map<string, number>();
  for (const payment of payments) {
    const net = netCollectedAmount(
      toNumber(payment.amount),
      payment.transaction_status,
      isCollectedPayment
    );
    if (net === 0) continue;
    collectedByInvoice.set(
      payment.jobber_invoice_id,
      (collectedByInvoice.get(payment.jobber_invoice_id) ?? 0) + net
    );
  }

  const photoCountByVisit = new Map<string, number>();
  for (const group of visitNoteGroups) {
    for (const note of group.notes) {
      photoCountByVisit.set(
        group.jobberVisitId,
        (photoCountByVisit.get(group.jobberVisitId) ?? 0) + note.photoUrls.length
      );
    }
  }

  const invoiceTotalById = new Map<string, number>(
    clientInvoiceRows.map((row) => [row.jobber_invoice_id, toNumber(row.total)])
  );

  const visitRowInputs: VisitRowInput[] = pastVisits.map((visit) => {
    const match = visitInvoiceMatches.get(visit.jobber_visit_id);
    const allocation = allocateInvoices(match, invoiceTotalById, collectedByInvoice);
    const numbers = (match?.invoiceIds ?? [])
      .map((invoiceId) => invoiceRowById.get(invoiceId)?.invoice_number)
      .filter((value): value is string => !!value);
    return {
      visitId: visit.jobber_visit_id,
      startAt: visit.start_at,
      title: visit.title,
      completed:
        (visit.visit_status ?? "").toUpperCase() === "COMPLETED" || !!visit.completed_at,
      crew: visitAssignedNamesMap.get(visit.jobber_visit_id) ?? [],
      minutes: visitDisplayDurationMap.get(visit.jobber_visit_id)?.minutes ?? null,
      invoiceNumber: numbers.length > 0 ? numbers.join(", ") : null,
      hasInvoice: allocation.hasInvoice,
      billed: allocation.hasInvoice ? allocation.billed : null,
      collected: allocation.collected,
      invoiceTotal: allocation.hasInvoice ? allocation.invoiceTotal : null,
      invoiceCollected: allocation.invoiceCollected,
      invoiceDue:
        (match?.invoiceIds ?? [])
          .map((invoiceId) => toDateOnly(invoiceRowById.get(invoiceId)?.due_date ?? null))
          .filter((value): value is string => !!value)
          .sort()
          .pop() ?? null,
      shared: allocation.shared,
      cost: visitDisplayTotalMap.get(visit.jobber_visit_id) ?? 0,
      photoCount: photoCountByVisit.get(visit.jobber_visit_id) ?? 0,
    };
  });
  const { rows: visitTableRows, totals: visitTotals } = buildVisitRows(
    visitRowInputs,
    LOW_MARGIN_PCT,
    todayPhoenix
  );
  const shownVisitRows = filterRows(visitTableRows, visitFilter).slice(0, 100);
  const attentionRows = visitTableRows.filter((row) => row.flags.length > 0);
  const visitHref = (visitId: string) =>
    `/customers/${encodeURIComponent(decodedId)}/visits/${encodeURIComponent(visitId)}`;

  const marginChartRows = visitTableRows
    .filter((row) => row.margin !== null)
    .slice(0, 12)
    .reverse();

  const voicemailTranscripts = await voicemailTranscriptsEarly;

  const latestContact = contactHistory.reduce<ContactHistoryEntry | null>(
    (latest, entry) =>
      !latest || entry.createdAt > latest.createdAt ? entry : latest,
    null
  );


  const balanceDue = toNumber(financials?.outstanding_balance ?? client.balance);
  const firstInvoiceDate = financials?.first_invoice_date ?? null;
  const trackedMarginPct = trackingSummary.marginPct;

  // ---- Overview, header and money details (rebuilt to match the mockup) ----
  const phoenixYear = todayPhoenix.slice(0, 4);
  const currentProperty =
    properties.find((property) => property.id === profile?.current_property_id) ??
    properties[0] ??
    null;
  const propertyAddress = currentProperty?.address ?? null;
  const streetLine = [propertyAddress?.street1, propertyAddress?.street2]
    .filter(Boolean)
    .join(" ");
  const cityLine = [
    [propertyAddress?.city, propertyAddress?.province].filter(Boolean).join(", "),
    propertyAddress?.postalCode,
  ]
    .filter(Boolean)
    .join(" ");
  const headerAddress = [streetLine, cityLine].filter(Boolean).join(", ");
  const headerLine = [headerAddress, phone, email].filter(Boolean).join(" | ");

  const [[{ data: reminderRuleRows }, { data: ratingRows }], sentReminderDays] =
    await Promise.all([reminderRulesAndRatingsEarly, sentReminderDaysEarly]);

  const nextVisitDay = toPhoenixDateString(nextVisit?.start_at ?? null);
  const reminder = nextVisitDay
    ? nextReminder({
        visitDay: nextVisitDay,
        today: todayPhoenix,
        ruleDays: (reminderRuleRows ?? []).map((row) => Number(row.days_before)),
        sentDays: sentReminderDays,
      })
    : ({ state: "none" } as const);
  const monthDay = (ymd: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(new Date(`${ymd}T00:00:00Z`));
  const reminderText =
    reminder.state === "due"
      ? `Goes out ${monthDay(reminder.dueDay)}`
      : reminder.state === "sent"
        ? "Already sent"
        : "None scheduled";

  const lastBilled =
    visitTableRows.find((row) => row.completed && row.billed !== null)?.billed ?? null;
  // The open job's own price is the truest per-visit price (Jobber and
  // native jobs both carry it). Falls back to the last invoice share when
  // the customer has no open job or several jobs at different prices.
  const openJobPrices = openJobs
    .map((job) => toNumber(job.total))
    .filter((amount) => amount > 0)
    .map((amount) => amount.toFixed(2));
  const jobPrice =
    openJobPrices.length > 0 && new Set(openJobPrices).size === 1
      ? Number(openJobPrices[0])
      : null;
  const visitPrice = jobPrice ?? lastBilled;
  const averageTrackedCost =
    visitTotals.trackedCount > 0 ? visitTotals.trackedCost / visitTotals.trackedCount : null;
  const expectedProfit =
    visitPrice !== null && averageTrackedCost !== null ? visitPrice - averageTrackedCost : null;
  const expectedMargin =
    visitPrice !== null && expectedProfit !== null
      ? marginPercent(visitPrice, expectedProfit)
      : null;
  const nextVisitCrew = nextVisit
    ? visitAssignedNamesMap.get(nextVisit.jobber_visit_id) ?? []
    : [];

  const openInvoices = clientInvoiceRows
    .filter((invoice) => !/draft|void|cancel|bad/i.test(invoice.status ?? ""))
    .map((invoice) => ({
      invoice,
      due: toNumber(invoice.total) - (collectedByInvoice.get(invoice.jobber_invoice_id) ?? 0),
    }))
    .filter((entry) => entry.due > 0.005);
  const paidThisYear = payments
    .filter((payment) => (toDateOnly(payment.payment_date) ?? "").startsWith(phoenixYear))
    .reduce(
      (sum, payment) =>
        sum +
        netCollectedAmount(toNumber(payment.amount), payment.transaction_status, isCollectedPayment),
      0
    );
  const failedCharges = payments.filter(
    (payment) =>
      toNumber(payment.amount) >= 0 &&
      !isCollectedPayment(payment.transaction_status) &&
      !/refund/i.test(payment.transaction_status ?? "")
  ).length;

  const cardLabel = autopayPaymentMethod?.stripePaymentMethodId
    ? methodLabel(
        autopayPaymentMethod.methodType,
        autopayPaymentMethod.cardBrand,
        autopayPaymentMethod.cardLast4 ?? "----"
      )
    : null;
  const autopayOn = !!autopayPaymentMethod?.autopayEnabled && !!cardLabel;

  const serviceMonths = buildServiceMonths(
    clientVisitLinks.map((visit) => ({
      month: toPhoenixDateString(visit.start_at)?.slice(0, 7) ?? null,
      completed: (visit.visit_status ?? "").toUpperCase() === "COMPLETED",
      upcoming: (toPhoenixDateString(visit.start_at) ?? "") >= todayPhoenix,
    })),
    todayPhoenix
  );

  const planRows: { k: string; v: string }[] = [
    { k: "Service", v: nextVisit?.title ?? pastVisits[0]?.title ?? "Not set" },
    { k: "Plan", v: profile?.subscription_plan?.trim() || "Not set" },
    {
      k: "Price",
      v: visitPrice !== null ? `${formatCurrencyPrecise(visitPrice)} per visit` : "Not set",
    },
    {
      k: "Turf size",
      v: profile?.turf_size_sqft
        ? `${Number(profile.turf_size_sqft).toLocaleString("en-US")} sq ft`
        : (profile?.turf_size_range ?? "Not set"),
    },
    { k: "Gate code", v: profile?.gate_code?.trim() || "Not set" },
  ];
  const moneyRows: { k: string; v: string }[] = [
    { k: "Open invoices", v: String(openInvoices.length) },
    { k: "Paid this year", v: formatCurrencyPrecise(paidThisYear) },
    { k: "Card on file", v: cardLabel ?? "None" },
    {
      k: "Autopay",
      v: autopayOn && autopayPaymentMethod
        ? `On, ${describeAutopaySchedule(autopayPaymentMethod.schedule)}`
        : "Off",
    },
    { k: "Failed charges", v: failedCharges > 0 ? String(failedCharges) : "None" },
  ];

  // Tags (migration 139), read on their own so the page works before
  // the migration is run.
  const [tagsByClient, allTags] = await tagsEarly;
  const customerTags = tagsByClient.get(decodedId) ?? [];

  // Vacation hold (migration 140), also read on its own.
  const holdToday = phoenixToday();
  const [customerHolds, recurringJobsForHold] = await holdsEarly;
  const holdViews: VacationHoldView[] = customerHolds.map((hold) => ({
    id: hold.id,
    range: formatHoldRange(hold, holdToday),
    status: holdStatus(hold, holdToday) === "active" ? "active" : "upcoming",
    reason: hold.reason,
    visitsRemoved: hold.visitsRemoved,
  }));
  const activeHold = holdViews.find((hold) => hold.status === "active");

  // Email bounce flag (migration 144), read on its own so the page works
  // before the migration is run.
  const { data: bounceRow } = await bounceEarly;
  const emailBounce =
    bounceRow?.email_bounced_at
      ? {
          at: bounceRow.email_bounced_at as string,
          reason: (bounceRow.email_bounce_reason as string | null) ?? null,
        }
      : null;

  const statusChips: { label: string; className: string }[] = [];
  if (cancellationStatus.permanentlyCanceledAt) {
    statusChips.push({ label: "Permanently canceled", className: "bg-red-100 text-red-800" });
  }
  if (emailBounce) {
    statusChips.push({ label: "Email bounced - fix the address", className: "bg-red-100 text-red-800" });
  }
  if (activeHold) {
    statusChips.push({ label: `On vacation hold (${activeHold.range})`, className: "bg-amber-100 text-amber-800" });
  }
  if (profile?.subscription_plan?.trim()) {
    statusChips.push({
      label: profile.subscription_plan.trim(),
      className: "bg-green-100 text-green-800",
    });
  }
  statusChips.push(
    autopayOn && cardLabel
      ? { label: `Autopay on (${cardLabel})`, className: "bg-green-100 text-green-800" }
      : cardLabel
        ? { label: "Autopay off", className: "bg-slate-100 text-slate-700" }
        : { label: "No card or bank on file", className: "bg-slate-100 text-slate-700" }
  );
  statusChips.push(
    profile?.notifications_opted_out
      ? { label: "Opted out of messages", className: "bg-amber-100 text-amber-800" }
      : { label: "Texts allowed", className: "bg-slate-100 text-slate-700" }
  );
  // What the customer chose themselves on the portal Notifications page.
  const chosenPrefs = describePrefs(
    prefsFor(await notificationPrefsEarly, decodedId)
  );
  if (chosenPrefs.length > 0) {
    statusChips.push({
      label: `Customer chose: ${chosenPrefs.join(", ")}`,
      className: "bg-amber-100 text-amber-800",
    });
  }

  const [review, reviewUrl, business] = await reviewEarly;

  // Color coding (Ryan, 2026-11-19): red for money overdue, orange for low
  // margin, blue for visit housekeeping (photos, costs, invoice link), green
  // for a good margin. Nothing before Aug 2026 shows up here.
  type AlertTone = "red" | "orange" | "blue" | "green";
  type AttentionItem = {
    title: string;
    detail: string;
    action: string;
    href: string;
    tone: AlertTone;
    // Good news is shown but does not count toward the "items" pill.
    counts: boolean;
  };
  const FLAG_DETAIL: Record<string, string> = {
    "No photos": "Crew did not upload before and after pictures.",
    "No costs logged": "Profit is not shown until materials and labor are entered.",
    "No invoice linked": "No invoice is dated in this visit's month.",
  };
  const alerts: AttentionItem[] = [];
  for (const entry of openInvoices
    .filter((entry) => {
      const day = toDateOnly(entry.invoice.due_date ?? entry.invoice.issue_date) ?? "";
      return day >= PROFIT_TRACKING_START_DATE && day <= todayPhoenix;
    })
    .slice(0, 3)) {
    alerts.push({
      title: `Invoice ${entry.invoice.invoice_number ?? ""} is unpaid.`.replace("  ", " "),
      detail: `${formatCurrencyPrecise(entry.due)} due.`,
      action: "See invoices",
      href: customerTabHref(decodedId, currentSearchParams, "invoices"),
      tone: "red",
      counts: true,
    });
  }
  for (const row of visitTableRows) {
    if (!isProfitTracked(row.startAt)) continue;
    for (const flag of row.flags) {
      if (flag === "Unpaid") continue;
      const low = flag === "Low margin";
      alerts.push({
        title: low
          ? `Low margin on ${formatDate(row.startAt)}: ${row.margin}%.`
          : `Visit on ${formatDate(row.startAt)}: ${flag.toLowerCase()}.`,
        detail: low ? `Under ${LOW_MARGIN_PCT}%.` : (FLAG_DETAIL[flag] ?? ""),
        action: flag === "No costs logged" ? "Log costs" : "Open visit",
        href: visitHref(row.visitId),
        tone: low ? "orange" : "blue",
        counts: true,
      });
    }
  }
  for (const row of visitTableRows
    .filter((entry) => entry.margin !== null && isProfitTracked(entry.startAt))
    .slice(0, 3)) {
    if (row.margin !== null && marginTier(row.margin) === "good") {
      alerts.push({
        title: `Good margin on ${formatDate(row.startAt)}: ${row.margin}%.`,
        detail: `Above ${GOOD_MARGIN_PCT}%.`,
        action: "Open visit",
        href: visitHref(row.visitId),
        tone: "green",
        counts: false,
      });
    }
  }
  const TONE_ORDER: Record<AlertTone, number> = { red: 0, orange: 1, blue: 2, green: 3 };
  alerts.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
  const alertCount = alerts.filter((alert) => alert.counts).length;
  const shownAlerts = alerts.slice(0, 8);
  const ALERT_CARD_CLASS: Record<AlertTone, string> = {
    red: "border-red-200 bg-red-50",
    orange: "border-orange-200 bg-orange-50",
    blue: "border-sky-200 bg-sky-50",
    green: "border-green-200 bg-green-50",
  };
  const ALERT_TITLE_CLASS: Record<AlertTone, string> = {
    red: "text-red-800",
    orange: "text-orange-800",
    blue: "text-sky-900",
    green: "text-green-800",
  };

  type ActivityItem = {
    at: string;
    title: string;
    detail: string;
    tag: "Visit" | "Payment" | "Invoice" | "Message" | "Rating";
    href?: string;
  };
  const activity: ActivityItem[] = [];
  for (const row of visitTableRows.slice(0, 5)) {
    if (!row.startAt) continue;
    const parts = [
      row.minutes ? `${formatMinutesShort(row.minutes)} on site` : null,
      row.crew.length > 0 ? row.crew.join(", ") : null,
      row.profit !== null ? `Profit ${formatCurrencyPrecise(row.profit)}` : null,
    ].filter(Boolean);
    activity.push({
      at: row.startAt,
      title: row.completed ? "Visit completed" : "Visit not completed",
      detail: parts.join(". "),
      tag: "Visit",
      href: visitHref(row.visitId),
    });
  }
  for (const invoice of [...clientInvoiceRows]
    .sort((a, b) => (b.issue_date ?? "").localeCompare(a.issue_date ?? ""))
    .slice(0, 4)) {
    if (!invoice.issue_date) continue;
    activity.push({
      at: invoice.issue_date,
      title: `Invoice ${invoice.invoice_number ?? ""} issued`.replace("  ", " "),
      detail: formatCurrencyPrecise(toNumber(invoice.total)),
      tag: "Invoice",
    });
  }
  for (const payment of payments.slice(0, 4)) {
    if (!payment.payment_date) continue;
    const ok = isCollectedPayment(payment.transaction_status);
    const isRefundRow = toNumber(payment.amount) < 0;
    const wasRefunded = !isRefundRow && /refund/i.test(payment.transaction_status ?? "");
    activity.push({
      at: payment.payment_date,
      title: isRefundRow
        ? `Refund issued ${formatCurrencyPrecise(Math.abs(toNumber(payment.amount)))}`
        : wasRefunded
          ? `Payment refunded (${formatCurrencyPrecise(toNumber(payment.amount))})`
          : ok
            ? `Payment received ${formatCurrencyPrecise(toNumber(payment.amount))}`
            : `Payment attempt did not go through (${formatCurrencyPrecise(toNumber(payment.amount))})`,
      detail: payment.payment_method ? formatStatus(payment.payment_method) : "",
      tag: "Payment",
    });
  }
  for (const entry of contactHistory.slice(0, 4)) {
    const inbound = entry.direction === "inbound";
    const channel = contactChannelLabel(entry.channel);
    const text = (entry.subject ?? entry.summary ?? "").slice(0, 110);
    activity.push({
      at: entry.createdAt,
      title: inbound ? `Customer ${entry.channel === "sms" ? "texted" : entry.channel === "call" ? "called" : "wrote"}` : `${channel} sent to customer`,
      detail: text,
      tag: "Message",
    });
  }
  for (const rating of ratingRows ?? []) {
    activity.push({
      at: rating.created_at as string,
      title: `${rating.score} star rating received`,
      detail: rating.invoice_number ? `Invoice ${rating.invoice_number}` : "",
      tag: "Rating",
    });
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));
  const recentActivity = activity.slice(0, 8);
  const ACTIVITY_TAG_CLASS: Record<ActivityItem["tag"], string> = {
    Visit: "bg-green-100 text-green-800",
    Payment: "bg-green-100 text-green-800",
    Invoice: "bg-amber-100 text-amber-800",
    Message: "bg-slate-100 text-slate-700",
    Rating: "bg-amber-100 text-amber-800",
  };


  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <div className="mb-3">
          <Link href="/customers" className="text-sm font-semibold text-[#7a5f12]">
            Customers / {client.name || "Unnamed Customer"}
          </Link>
        </div>

        <header className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-bold sm:text-4xl">
              {client.name || "Unnamed Customer"}
            </h1>

            {client.companyName && (
              <p className="text-lg text-[#6b705c]">{client.companyName}</p>
            )}

            <p className="text-sm text-[#4d5242]">
              {headerLine || "No contact details on file"}
            </p>

            <div className="mt-1 flex flex-wrap items-center gap-2">
              {statusChips.map((chip) => (
                <span
                  key={chip.label}
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${chip.className}`}
                >
                  {chip.label}
                </span>
              ))}
              <ReviewChip
                clientId={decodedId}
                standing={reviewStanding(review, new Date())}
                askedOn={review?.last_asked_at ? formatDate(review.last_asked_at) : null}
                reviewerName={review?.reviewer_name ?? null}
                message={reviewAskMessage({ name: client.name, business: business.name, owner: business.ownerFirstName, url: reviewUrl })}
              />
              <span className="text-xs text-[#6b705c]">
                Customer since {formatDate(client.createdAt)}
              </span>
            </div>

            <CustomerTagsEditor
              jobberClientId={decodedId}
              initialTags={customerTags}
              suggestions={allTags}
              canEdit={currentUser?.role === "admin" || currentUser?.role === "manager"}
            />
          </div>

          {/* Look-and-feel pass (2026-12-21): icon + short label three
              across on a phone. */}
          <div className="grid shrink-0 grid-cols-3 items-start gap-2 sm:flex sm:flex-wrap lg:flex-nowrap lg:justify-end">
            <ComposeSmsForm
              jobberClientId={decodedId}
              buttonClassName="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#174734] bg-white px-3 py-2 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white sm:px-4"
              buttonLabel={<><MessageSquareIcon size={16} /><span>Text</span></>}
            />
            <ComposeEmailForm
              jobberClientId={decodedId}
              buttonClassName="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#174734] bg-white px-3 py-2 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white sm:px-4"
              buttonLabel={<><MailIcon size={16} /><span>Email</span></>}
            />
            <LogCallForm
              jobberClientId={decodedId}
              numbers={callNumbers}
              buttonClassName="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#174734] bg-white px-3 py-2 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white sm:px-4"
              buttonLabel={<><PhoneCallIcon size={16} /><span>Call</span></>}
            />
            <RemindMe
              clientId={decodedId}
              text="Follow up"
              buttonClassName="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#174734] bg-white px-3 py-2 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white sm:px-4"
              buttonLabel={<><BellIcon size={16} /><span>Remind</span></>}
            />
            <AddJobModal
              presetCustomer={{ id: decodedId, name: client.name || "Unnamed Customer" }}
              triggerLabel="+ Job"
              triggerClassName="flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl bg-[#174734] px-3 py-2 text-sm font-bold text-white transition hover:bg-[#226246] sm:px-4"
            />
          </div>
        </header>

        <section
          aria-label="Customer summary"
          className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6"
        >
          <KpiCard
            label="Lifetime revenue"
            value={formatCurrency(lifetimeCollected)}
            sub={
              firstInvoiceDate
                ? `${visitTotals.visitCount} visits since ${formatDate(firstInvoiceDate)}`
                : "No invoices yet"
            }
          />
          <KpiCard
            label={`Profit since ${PROFIT_TRACKING_START_LABEL}`}
            value={trackingSummary.invoiceCount > 0 ? formatCurrency(trackingSummary.profit) : "-"}
            sub={
              trackingSummary.invoiceCount > 0
                ? `${trackingSummary.invoiceCount} invoice${trackingSummary.invoiceCount === 1 ? "" : "s"} with costs tracked`
                : "No tracked invoices yet"
            }
            tone={trackingSummary.invoiceCount > 0 ? (trackingSummary.profit >= 0 ? "good" : "warn") : undefined}
          />
          <KpiCard
            label="Avg profit margin"
            value={trackedMarginPct !== null ? `${trackedMarginPct.toFixed(0)}%` : "-"}
            sub={`Since ${PROFIT_TRACKING_START_LABEL}. Good above ${GOOD_MARGIN_PCT}%, low below ${LOW_MARGIN_PCT}%`}
            tone={
              trackedMarginPct === null
                ? undefined
                : marginTier(trackedMarginPct) === "good"
                  ? "good"
                  : marginTier(trackedMarginPct) === "low"
                    ? "warn"
                    : undefined
            }
          />
          <KpiCard
            label="Balance due"
            value={formatCurrencyPrecise(balanceDue)}
            sub={balanceDue > 0 ? "Open on invoices" : "Nothing owed"}
            tone={balanceDue > 0 ? "warn" : undefined}
          />
          <KpiCard
            label="Next visit"
            value={
              nextVisit?.start_at
                ? new Intl.DateTimeFormat("en-US", {
                    timeZone: "America/Phoenix",
                    month: "short",
                    day: "numeric",
                  }).format(new Date(nextVisit.start_at))
                : "None booked"
            }
            sub={
              nextVisit?.start_at
                ? new Intl.DateTimeFormat("en-US", {
                    timeZone: "America/Phoenix",
                    weekday: "long",
                    ...timeParts(nextVisit.start_at),
                  }).format(new Date(nextVisit.start_at))
                : undefined
            }
          />
          <KpiCard
            label="Last contact"
            value={
              latestContact
                ? formatContactHistoryTimestamp(latestContact.createdAt)
                    .replace(/, \d{4}/, "")
                    .split(/, (?=\d{1,2}:\d{2})/)[0]
                : "None yet"
            }
            sub={
              latestContact
                ? [
                    formatContactHistoryTimestamp(latestContact.createdAt).split(/, (?=\d{1,2}:\d{2})/)[1],
                    `${contactChannelLabel(latestContact.channel)} ${latestContact.direction === "inbound" ? "from customer" : "to customer"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : undefined
            }
          />
        </section>

        <nav
          aria-label="Customer sections"
          className="mb-6 flex flex-wrap gap-1 border-b-2 border-[#e4dfd0]"
        >
          {CUSTOMER_TABS.map((item) => {
            const active = item.key === tab;
            return (
              <Link
                key={item.key}
                href={customerTabHref(decodedId, currentSearchParams, item.key)}
                aria-current={active ? "page" : undefined}
                className={`-mb-0.5 border-b-[3px] px-4 py-3 text-sm font-bold ${
                  active
                    ? "border-[#174734] text-[#174734]"
                    : "border-transparent text-[#6b705c] hover:text-[#174734]"
                }`}
              >
                {item.key === "visits" ? `Visits (${pastVisits.length})` : item.label}
              </Link>
            );
          })}
        </nav>

        <div
          className={
            tab === "property"
              ? "grid items-start gap-5 xl:grid-cols-2 xl:grid-rows-[auto_1fr]"
              : tab === "settings"
                ? "grid items-start gap-5 xl:grid-cols-2"
                : "space-y-5"
          }
        >
          <>
            {tab === "overview" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
                <div className="space-y-6">
                  <section className="rounded-2xl bg-white p-5 shadow">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-bold">Needs attention</h2>
                      {alertCount > 0 && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                          {alertCount} item{alertCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    {shownAlerts.length === 0 ? (
                      <p className="mt-3 text-sm text-[#6b705c]">
                        Nothing needs attention right now. Only visits since{" "}
                        {PROFIT_TRACKING_START_LABEL} are checked.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {shownAlerts.map((alert, index) => (
                          <div
                            key={index}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${ALERT_CARD_CLASS[alert.tone]}`}
                          >
                            <p className="text-sm">
                              <strong className={ALERT_TITLE_CLASS[alert.tone]}>{alert.title}</strong>
                              {alert.detail && (
                                <span className="text-[#5c614f]"> {alert.detail}</span>
                              )}
                            </p>
                            <Link
                              href={alert.href}
                              className="whitespace-nowrap text-sm font-bold underline"
                            >
                              {alert.action}
                            </Link>
                          </div>
                        ))}
                        {attentionRows.length > 0 && alerts.length > shownAlerts.length && (
                          <Link
                            href={`${customerTabHref(decodedId, currentSearchParams, "visits")}&show=attention`}
                            className="inline-block text-sm font-semibold text-[#7a5f12]"
                          >
                            See all {attentionRows.length} flagged visits
                          </Link>
                        )}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl bg-white p-5 shadow">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-bold">Next visit</h2>
                      {nextVisit && (
                        <Link
                          href={visitHref(nextVisit.jobber_visit_id)}
                          className="text-sm font-bold underline"
                        >
                          Open visit
                        </Link>
                      )}
                    </div>
                    {nextVisit ? (
                      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-4">
                        <div>
                          <p className="text-xl font-extrabold">
                            {formatVisitDateTime(nextVisit.start_at)}
                          </p>
                          <p className="mt-0.5 text-sm text-[#4d5242]">
                            {nextVisit.title ?? "Visit"}
                            {" | "}
                            {nextVisitCrew.length > 0
                              ? `Crew: ${nextVisitCrew.join(", ")}`
                              : "Crew not assigned yet"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                          <div>
                            <p className="text-[#5c614f]">Expected price</p>
                            <p className="text-base font-extrabold">
                              {visitPrice !== null ? formatCurrencyPrecise(visitPrice) : "-"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#5c614f]">Expected profit</p>
                            <p className="text-base font-extrabold text-green-700">
                              {expectedProfit !== null
                                ? `${formatCurrency(expectedProfit)}${expectedMargin !== null ? ` (${expectedMargin}%)` : ""}`
                                : "-"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#5c614f]">Reminder</p>
                            <p className="text-base font-extrabold">{reminderText}</p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                        No upcoming visit scheduled.
                      </p>
                    )}
                    {nextVisit && <BookingConfirmationButton visitId={nextVisit.jobber_visit_id} className="mt-4" />}
                    {nextVisit && (
                      <p className="mt-3 text-xs text-[#6b705c]">
                        Expected price is the price per visit on the open job, or the last invoice if there is none. Expected profit uses the average cost of
                        visits tracked since {PROFIT_TRACKING_START_LABEL}. Edit materials and
                        equipment for this visit on the Visits tab.
                      </p>
                    )}
                  </section>

                  <section className="rounded-2xl bg-white p-5 shadow">
                    <h2 className="text-lg font-bold">Recent activity</h2>
                    {recentActivity.length === 0 ? (
                      <p className="mt-3 text-sm text-[#6b705c]">Nothing yet.</p>
                    ) : (
                      <div className="mt-3 flex flex-col">
                        {recentActivity.map((item, index) => (
                          <div
                            key={index}
                            className="flex gap-3.5 border-t border-[#f0eee6] py-3 first:border-t-0"
                          >
                            <p className="w-20 shrink-0 pt-0.5 text-xs text-[#5c614f]">
                              {formatDate(item.at)}
                            </p>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold">
                                {item.href ? (
                                  <Link href={item.href} className="underline">
                                    {item.title}
                                  </Link>
                                ) : (
                                  item.title
                                )}
                              </p>
                              {item.detail && (
                                <p className="text-[13px] text-[#5c614f]">{item.detail}</p>
                              )}
                            </div>
                            <span
                              className={`h-fit rounded-full px-2 py-0.5 text-[11px] font-bold ${ACTIVITY_TAG_CLASS[item.tag]}`}
                            >
                              {item.tag}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                <div className="space-y-6">
                  <section className="rounded-2xl bg-white p-5 shadow">
                    <h2 className="text-lg font-bold">Profit margin by visit</h2>
                    <p className="mt-0.5 text-xs text-[#5c614f]">
                      Margin per visit since {PROFIT_TRACKING_START_LABEL}
                    </p>
                    {marginChartRows.length === 0 ? (
                      <p className="mt-4 text-sm text-[#6b705c]">
                        No visits with costs and an invoice yet.
                      </p>
                    ) : (
                      <>
                        <div className="mt-4 flex h-[110px] items-end gap-1.5">
                          {marginChartRows.map((row) => {
                            const margin = Math.max(0, Math.min(100, row.margin ?? 0));
                            const tier = marginTier(row.margin ?? 0);
                            return (
                              <Link
                                key={row.visitId}
                                href={visitHref(row.visitId)}
                                title={`${formatDate(row.startAt)}: ${row.margin}%`}
                                className="flex h-full flex-1 flex-col justify-end"
                              >
                                <span
                                  className={`w-full rounded-t ${
                                    tier === "good"
                                      ? "bg-[#226246]"
                                      : tier === "low"
                                        ? "bg-[#c2410c]"
                                        : "bg-[#9aa79f]"
                                  }`}
                                  style={{ height: `${Math.max(4, (margin / 100) * 110)}px` }}
                                />
                              </Link>
                            );
                          })}
                        </div>
                        <div className="mt-1.5 flex justify-between text-xs text-[#5c614f]">
                          <span>{formatDate(marginChartRows[0].startAt)}</span>
                          <span>
                            {formatDate(marginChartRows[marginChartRows.length - 1].startAt)}
                          </span>
                        </div>
                        <p className="mt-3 text-[13px] text-[#4d5242]">
                          {visitTotals.trackedMargin !== null
                            ? `Average margin ${visitTotals.trackedMargin}%. `
                            : ""}
                          {marginChartRows.filter((row) => marginTier(row.margin ?? 0) === "low").length > 0
                            ? `${marginChartRows.filter((row) => marginTier(row.margin ?? 0) === "low").length} low visit${marginChartRows.filter((row) => marginTier(row.margin ?? 0) === "low").length === 1 ? "" : "s"} under ${LOW_MARGIN_PCT}% (orange). `
                            : `No visits under ${LOW_MARGIN_PCT}%. `}
                          Green is above {GOOD_MARGIN_PCT}%.{" "}
                          Costs were not tracked before {PROFIT_TRACKING_START_LABEL}, so earlier
                          visits show revenue only.
                        </p>
                      </>
                    )}
                  </section>

                  <section className="rounded-2xl bg-white p-5 shadow">
                    <h2 className="text-lg font-bold">Service plan</h2>
                    <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
                      {planRows.map((row) => (
                        <div key={row.k} className="contents">
                          <dt className="text-[#5c614f]">{row.k}</dt>
                          <dd className="text-right font-bold">{row.v}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-4 text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
                      Service months
                    </p>
                    <div className="mt-2 grid grid-cols-6 gap-1.5">
                      {serviceMonths.map((month) => {
                        const total = month.done + month.scheduled;
                        const style =
                          month.done > 0
                            ? "bg-[#174734] text-white"
                            : month.scheduled > 0
                              ? "border-2 border-[#174734] text-[#174734]"
                              : "bg-[#f0eee6] text-[#9a9a8a]";
                        return (
                          <div
                            key={month.key}
                            title={`${month.label} ${month.key.slice(0, 4)}: ${month.done} done, ${month.scheduled} scheduled`}
                            className={`rounded-lg px-1 py-1.5 text-center text-xs font-bold ${style} ${
                              month.isCurrent ? "ring-2 ring-[#d9a441] ring-offset-1" : ""
                            }`}
                          >
                            <div>{month.label}</div>
                            <div className="text-[10px] font-semibold opacity-80">
                              {total > 0 ? `${total} visit${total === 1 ? "" : "s"}` : "none"}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[11px] text-[#6b705c]">
                      Filled means serviced, outlined means scheduled, gray means no visit.
                    </p>
                    <Link
                      href={customerTabHref(decodedId, currentSearchParams, "property")}
                      className="mt-3 inline-block text-[13px] font-bold underline"
                    >
                      Edit plan notes, turf size and gate code
                    </Link>
                  </section>

                  <VacationHoldCard
                    jobberClientId={decodedId}
                    holds={holdViews}
                    today={holdToday}
                    canEdit={currentUser?.role === "admin" || currentUser?.role === "manager"}
                    hasRecurringJob={recurringJobsForHold.ok && recurringJobsForHold.value.length > 0}
                  />

                  <section className="rounded-2xl bg-white p-5 shadow">
                    <h2 className="text-lg font-bold">Money snapshot</h2>
                    <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
                      {moneyRows.map((row) => (
                        <div key={row.k} className="contents">
                          <dt className="text-[#5c614f]">{row.k}</dt>
                          <dd className="text-right font-bold">{row.v}</dd>
                        </div>
                      ))}
                    </dl>
                    <Link
                      href={customerTabHref(decodedId, currentSearchParams, "invoices")}
                      className="mt-4 inline-block text-[13px] font-bold underline"
                    >
                      See every invoice and payment
                    </Link>
                  </section>
                </div>
              </div>
            )}

            {tab === "property" && (
            <CustomerContactsSection
              jobberClientId={decodedId}
              firstName={client.firstName ?? null}
              lastName={client.lastName ?? null}
              companyName={client.companyName ?? null}
              emailBounce={emailBounce}
              email={email}
              phone={phone}
              lifetimeCollected={lifetimeCollected}
              properties={properties}
              currentPropertyId={profile?.current_property_id ?? null}
              contacts={additionalContacts}
              addresses={additionalAddresses}
            />
            )}


            {tab === "jobs" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Open Jobs</h2>
                <AddJobModal
                  presetCustomer={{ id: decodedId, name: client.name || "Unnamed Customer" }}
                  triggerLabel="+ Add Job"
                  triggerClassName="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246]"
                />
              </div>

              <div className="mt-3 space-y-2">
                {openJobs.length > 0 ? (
                  openJobs.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-xl border border-[#e7e2d5] px-3 py-2"
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">
                            Job #{job.jobNumber ?? "—"}
                            {job.title ? ` — ${job.title}` : ""}
                          </p>

                          <p className="text-xs text-[#6b705c]">
                            {formatDate(job.startAt)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                              job.jobStatus
                            )}`}
                          >
                            {formatStatus(job.jobStatus)}
                          </span>

                          <p className="text-sm font-bold">
                            {formatCurrency(job.total)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-3 border-t border-[#f0eee6] pt-2">
                        <Link
                          href={`/jobs/${encodeURIComponent(job.id)}/edit`}
                          className="text-xs font-semibold text-[#9c7a20] hover:underline"
                        >
                          Manage →
                        </Link>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No open jobs right now.
                  </p>
                )}
              </div>
            </section>
            )}

            {tab === "jobs" && <EarlierRecords clientId={decodedId} kind="quote" />}

            {/* A failed lookup must never show an empty form: saving it
                would wipe the real gate code, notes and so on. */}
            {tab === "property" && !profile && (
              <p className="rounded-2xl border border-red-200 bg-white p-5 text-sm font-semibold text-red-700 shadow">
                The property profile and notes couldn&apos;t load. Nothing was changed. Refresh the page.
              </p>
            )}

            {tab === "property" && profile && (
            <section className="xl:col-start-2 xl:row-span-2 xl:row-start-1 rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">
                Property Profile
              </h2>

              <form
                action={updateCustomerProfile.bind(null, decodedId)}
                className="mt-4 space-y-4"
              >
                <TurfSizeField
                  initialRange={profile?.turf_size_range ?? null}
                  initialExact={profile?.turf_size_sqft ?? null}
                />
                <Link
                  href={`/measure?customerId=${encodeURIComponent(decodedId)}`}
                  className="-mt-2 inline-block text-xs font-bold text-[#9c7a20] underline"
                >
                  Measure on satellite map
                </Link>

                <div>
                  <label
                    htmlFor="gate_code"
                    className="text-xs font-bold text-[#9c7a20]"
                  >
                    Gate Code
                  </label>

                  <input
                    id="gate_code"
                    name="gate_code"
                    type="text"
                    defaultValue={profile?.gate_code ?? ""}
                    className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="service_instructions"
                    className="text-xs font-bold text-[#9c7a20]"
                  >
                    Service Instructions
                  </label>

                  <textarea
                    id="service_instructions"
                    name="service_instructions"
                    rows={3}
                    defaultValue={profile?.service_instructions ?? ""}
                    className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                  />
                </div>

                {/* Ryan (2026-09-24): kept visible alongside Turf Size/
                   Gate Code/Service Instructions above rather than
                   buried in "More property details" -- an account-level
                   opt-out staff should see at a glance, not dig for.
                   Only blocks automated sends (lib/notifications.ts);
                   manually sending this customer an email/text still
                   works either way. */}
                <div className="flex items-start gap-2 rounded-lg border border-[#e7e2d5] bg-[#f7f6f1] p-3">
                  <input
                    id="notifications_opted_out"
                    name="notifications_opted_out"
                    type="checkbox"
                    defaultChecked={profile?.notifications_opted_out ?? false}
                    className="mt-0.5"
                  />

                  <label
                    htmlFor="notifications_opted_out"
                    className="text-xs text-[#174734]"
                  >
                    <span className="font-bold">
                      Don&apos;t send this customer any automated
                      notifications
                    </span>
                    <br />
                    Stops visit reminders, review requests, quote/invoice
                    emails &amp; texts, and payment receipts. Staff can
                    still email or text them manually.
                  </label>
                </div>

                {/* Ryan (2026-09-17): Property Profile was a long form,
                   always fully open. Collapsing it by default cleans up
                   the page, but Turf Size, Gate Code, and Service
                   Instructions (above) stay visible even when closed --
                   the fields staff need at a glance most often. A plain
                   <details> keeps this simple: fields inside stay in the
                   DOM and still submit with the rest of the form even
                   while collapsed, so Save Profile needs no changes. */}
                <details open className="rounded-xl border border-[#e7e2d5] px-3 py-2">
                  <summary className="cursor-pointer text-xs font-bold text-[#9c7a20]">
                    More property details
                  </summary>

                  <div className="mt-3 space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="pet_count"
                          className="text-xs font-bold text-[#9c7a20]"
                        >
                          Pet Count
                        </label>

                        <input
                          id="pet_count"
                          name="pet_count"
                          type="number"
                          min="0"
                          defaultValue={profile?.pet_count ?? ""}
                          className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="odor_level"
                          className="text-xs font-bold text-[#9c7a20]"
                        >
                          Odor Level
                        </label>

                        <select
                          id="odor_level"
                          name="odor_level"
                          defaultValue={profile?.odor_level ?? ""}
                          className="mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                        >
                          <option value="">Not set</option>
                          <option value="None">None</option>
                          <option value="Mild">Mild</option>
                          <option value="Moderate">Moderate</option>
                          <option value="Severe">Severe</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="pet_names"
                        className="text-xs font-bold text-[#9c7a20]"
                      >
                        Pet Names
                      </label>

                      <input
                        id="pet_names"
                        name="pet_names"
                        type="text"
                        defaultValue={profile?.pet_names ?? ""}
                        placeholder="e.g. Max, Bella"
                        className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="subscription_plan"
                        className="text-xs font-bold text-[#9c7a20]"
                      >
                        Subscription / Plan Notes
                      </label>

                      <input
                        id="subscription_plan"
                        name="subscription_plan"
                        type="text"
                        defaultValue={profile?.subscription_plan ?? ""}
                        className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                      />
                    </div>

                    <ReferralSourceField
                      // Forces a fresh remount whenever the saved value
                      // actually changes (e.g. right after Save Profile).
                      // ReferralSourceField's <select> is a controlled input
                      // that seeds its local state from initialSource only
                      // once, on mount (useState(initialSource ?? "")) --
                      // every other field on this form uses a plain
                      // defaultValue instead, so this is the one field that
                      // needs a key to pick up the newly-saved value instead
                      // of clinging to whatever it showed before the save
                      // (which looked like it had reverted to "Not set" when
                      // a customer had no prior source on file).
                      key={`${profile?.referral_source ?? "none"}:${
                        profile?.referred_by_customer_id ?? "none"
                      }:${profile?.referral_campaign_id ?? "none"}`}
                      initialSource={profile?.referral_source ?? null}
                      initialReferredBy={referredByCustomer}
                      initialCampaignId={profile?.referral_campaign_id ?? null}
                      customers={referralPickerData.customers}
                      campaigns={referralPickerData.campaigns}
                      options={referralPickerData.options}
                    />

                    <div className="flex items-start gap-2 rounded-lg border border-[#e7e2d5] bg-[#f7f6f1] p-3">
                      <input
                        id="gallery_consent"
                        name="gallery_consent"
                        type="checkbox"
                        defaultChecked={profile?.gallery_consent ?? true}
                        className="mt-0.5"
                      />

                      <label
                        htmlFor="gallery_consent"
                        className="text-xs text-[#174734]"
                      >
                        <span className="font-bold">
                          OK to use photos of this property on the website
                        </span>
                        <br />
                        On for everyone. Uncheck it if this customer asks us
                        not to, and their photos come off the website.
                      </label>
                    </div>
                  </div>
                </details>

                <button
                  type="submit"
                  className="rounded-lg bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
                >
                  Save Profile
                </button>
              </form>
            </section>
            )}

            {tab === "property" && profile && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Notes</h2>

              <form
                action={updateGeneralNotes.bind(null, decodedId)}
                className="mt-4"
              >
                <label
                  htmlFor="notes"
                  className="text-xs font-bold text-[#9c7a20]"
                >
                  General Notes
                </label>

                <textarea
                  id="notes"
                  name="notes"
                  rows={2}
                  defaultValue={profile?.notes ?? ""}
                  placeholder="Standing notes not tied to a specific visit — e.g. prefers text over email"
                  className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                />

                <button
                  type="submit"
                  className="mt-2 rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold text-[#174734] transition hover:bg-[#f7f6f1]"
                >
                  Save
                </button>
              </form>

              <div className="mt-5 border-t border-[#e7e2d5] pt-4">
                <AddVisitNoteForm
                  jobberClientId={decodedId}
                  noteableVisits={noteableVisits}
                />
              </div>

              <div className="mt-5 max-h-[500px] space-y-4 overflow-y-auto border-t border-[#e7e2d5] pt-4 pr-1">
                {visitNoteGroups.length > 0 ? (
                  visitNoteGroups.map((group: VisitNoteGroup) => (
                    <div key={group.jobberVisitId}>
                      <p className="text-xs font-bold text-[#174734]">
                        {group.visitDateLabel}
                        {group.visitTitle ? ` — ${group.visitTitle}` : ""}
                      </p>

                      <div className="mt-2 space-y-2">
                        {group.notes.map((note) => (
                          <VisitNoteItem
                            key={note.id}
                            jobberVisitId={note.jobberVisitId}
                            note={note.note}
                            photoUrls={note.photoUrls}
                            photoPaths={note.photoPaths}
                            authorName={note.authorName}
                            createdAtLabel={formatVisitDateTime(note.createdAt)}
                            canManage={isAdmin}
                            onRemovePhoto={removeVisitPhoto.bind(
                              null,
                              decodedId,
                              note.id
                            )}
                            onUpdate={updateVisitNoteText.bind(
                              null,
                              decodedId,
                              note.id
                            )}
                            onDelete={deleteVisitNoteAction.bind(
                              null,
                              decodedId,
                              note.id
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No visit notes yet.
                  </p>
                )}
              </div>

              {jobberJobNotes.length > 0 && (
                <details className="mt-5 border-t border-[#e7e2d5] pt-4">
                  <summary className="cursor-pointer list-none text-xs font-bold text-[#9c7a20]">
                    Earlier notes and photos ({formatNumber(jobberJobNotes.length)}) ▾
                  </summary>

                  <div className="mt-3 max-h-[500px] space-y-2 overflow-y-auto pr-1">
                    {jobberJobNotes.map((note: JobberJobNote) => (
                      <div
                        key={note.id}
                        className="rounded-xl bg-[#f7f6f1] px-3 py-2"
                      >
                        {note.message && (
                          <p className="text-sm text-[#174734]">
                            {note.message}
                          </p>
                        )}

                        <PhotoGrid
                          photos={note.photoUrls.map((url, i) => ({
                            url,
                            path: note.photoPaths[i],
                          }))}
                          onRemove={removeImportedJobNotePhoto.bind(
                            null,
                            decodedId,
                            note.id
                          )}
                        />

                        <p className="mt-1 text-[10px] text-[#9c7a20]">
                          {note.jobNumber ? `Job #${note.jobNumber}` : "Job"}
                          {" · "}
                          {note.createdAt
                            ? formatVisitDateTime(note.createdAt)
                            : "Unknown date"}
                        </p>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </section>
            )}

            {tab === "messages" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Contact History</h2>

              <div className="mt-4 flex flex-wrap gap-2">
                <ComposeEmailForm jobberClientId={decodedId} />
                <ComposeSmsForm jobberClientId={decodedId} />
                <LogCallForm jobberClientId={decodedId} numbers={callNumbers} />
              </div>

              <div className="mt-4 max-h-[500px] space-y-2 overflow-y-auto border-t border-[#e7e2d5] pt-4 pr-1">
                {contactHistory.length > 0 ? (
                  contactHistory.map((entry: ContactHistoryEntry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl bg-[#f7f6f1] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
                          {contactChannelLabel(entry.channel)}
                        </span>
                        {entry.direction === "inbound" && (
                          <span className="text-[10px] font-bold text-[#6b705c]">
                            Inbound
                          </span>
                        )}
                        {entry.relatedType === "gmail" && (
                          <span className="text-[10px] font-bold text-[#9c9887]">From Gmail</span>
                        )}
                        {entry.channel === "sms" &&
                          deliveryBadge(entry.deliveryStatus, entry.deliveryErrorCode) && (
                            <span
                              className={`text-[10px] font-bold ${
                                deliveryBadge(entry.deliveryStatus, entry.deliveryErrorCode)
                                  ?.tone === "bad"
                                  ? "text-red-600"
                                  : "text-green-700"
                              }`}
                            >
                              {deliveryBadge(entry.deliveryStatus, entry.deliveryErrorCode)?.label}
                            </span>
                          )}
                        {entry.channel === "email" && entry.openedAt && (
                          <span className="text-[10px] font-bold text-green-700">
                            Opened {formatVisitDateTime(entry.openedAt)}
                          </span>
                        )}
                      </div>

                      {entry.subject && (
                        <p className="mt-1 text-sm font-semibold text-[#174734]">
                          {entry.subject}
                        </p>
                      )}

                      {entry.summary && (
                        <p className="mt-0.5 whitespace-pre-wrap text-sm text-[#174734]">
                          {entry.summary}
                        </p>
                      )}

                      {entry.relatedType === "voicemail" && entry.relatedId ? (
                        <audio
                          controls
                          preload="none"
                          src={`/api/voicemail/${entry.relatedId}`}
                          className="mt-2 h-9 w-full max-w-xs"
                        />
                      ) : null}

                      {entry.relatedType === "voicemail" && entry.relatedId && voicemailTranscripts.get(entry.relatedId) ? (
                        <p className="mt-1.5 text-sm italic text-[#4b5043]">
                          &ldquo;{voicemailTranscripts.get(entry.relatedId)}&rdquo;
                        </p>
                      ) : null}

                      <p className="mt-1 text-xs font-semibold text-[#9c7a20]">
                        {entry.createdByName ? `${entry.createdByName} · ` : ""}
                        {formatContactHistoryTimestamp(entry.createdAt)}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No contact history yet.
                  </p>
                )}
              </div>
            </section>
            )}

            {tab === "settings" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Customer status</h2>
            <div className="mt-3">
              <PermanentlyCanceledForm
                jobberClientId={decodedId}
                isCanceled={cancellationStatus.permanentlyCanceledAt !== null}
                canceledAt={cancellationStatus.permanentlyCanceledAt}
                canceledReason={cancellationStatus.permanentlyCanceledReason}
                reasons={CHURN_REASONS}
              />
            </div>
            </section>
            )}

            {tab === "settings" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">
                Marketing Attribution
              </h2>

              {attributionLeads.length > 0 ? (
                <div className="mt-4 space-y-3">
                  {attributionLeads.map((lead) => (
                    <div
                      key={lead.id}
                      className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm"
                    >
                      <p className="font-bold text-[#174734]">
                        {lead.campaign ? (
                          <Link
                            href={`/campaigns/${lead.campaign.slug}`}
                            className="hover:underline"
                          >
                            {lead.campaign.alias || lead.campaign.name}
                          </Link>
                        ) : (
                          lead.source || "Unknown source"
                        )}
                      </p>
                      <p className="mt-1 text-xs text-[#6b705c]">
                        First captured {formatDate(lead.created_at)} via{" "}
                        {lead.source || "unknown source"} · Lead status:{" "}
                        {lead.status || "New"}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                  No QR scan or tracked link found for this customer&apos;s
                  phone or email yet.
                </div>
              )}
            </section>
            )}
          </>

          <>
            {tab === "visits" && (
              <div>
          <div className="w-full rounded-2xl bg-white p-4 shadow sm:p-5 lg:flex-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
                  Profitability · {profitTimeframeLabel}
                </p>

                {profitSummary.invoiceCount > 0 && (
                  <p className="text-[11px] text-[#6b705c]">
                    Based on {profitSummary.invoiceCount} invoice
                    {profitSummary.invoiceCount === 1 ? "" : "s"}
                  </p>
                )}
              </div>

              <ProfitTimeframePicker
                current={profitTimeframe}
                options={PROFIT_TIMEFRAME_OPTIONS}
                paramName="profitRange"
              />
            </div>

            {/* Ryan (2026-09-20): the desktop 4-across grid was reused
                as-is below `sm` (a 2-col grid, 4th tile spanning both
                columns) and it made every number cramped -- two ~24px
                bold currency values squeezed into ~140px-wide phone
                columns, plus an orphaned empty cell next to Profit
                Margin. Mobile gets its own single-column stack instead
                (full-width rows, no leftover gaps) with a bump up to
                text-3xl since each value now has the whole row to
                itself; sm: and up keeps the original 4-column layout
                and text-2xl sizing untouched -- that's the one Ryan
                confirmed looks right on desktop. */}
            <div className="mt-4 grid grid-cols-1 gap-4 divide-y divide-[#f0eee6] sm:grid-cols-4 sm:gap-x-6 sm:gap-y-4 sm:divide-y-0">
              <div className="pt-4 first:pt-0 sm:pt-0">
                <p className="text-xs font-bold text-[#9c7a20]">
                  Amount Collected
                </p>
                <p className="mt-0.5 text-3xl font-bold sm:text-2xl">
                  {formatCurrency(amountCollectedForTimeframe)}
                </p>
              </div>

              <div className="pt-4 first:pt-0 sm:pt-0">
                <p className="text-xs font-bold text-[#9c7a20]">
                  Estimated Profit
                </p>
                <p
                  className={`mt-0.5 text-3xl font-bold sm:text-2xl ${
                    estimatedProfit >= 0 ? "text-green-700" : "text-red-600"
                  }`}
                >
                  {formatCurrency(estimatedProfit)}
                </p>
              </div>

              <div className="pt-4 first:pt-0 sm:pt-0">
                <p className="text-xs font-bold text-[#9c7a20]">
                  Profit Margin
                </p>
                <p
                  className={`mt-0.5 text-3xl font-bold sm:text-2xl ${
                    profitMarginPct === null
                      ? "text-[#6b705c]"
                      : meetsProfitTarget
                        ? "text-green-700"
                        : "text-red-600"
                  }`}
                >
                  {profitMarginPct !== null
                    ? `${profitMarginPct.toFixed(1)}%`
                    : "—"}
                </p>
              </div>

              <div className="pt-4 first:pt-0 sm:pt-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-bold text-[#9c7a20]">
                    Price Needed for
                  </p>
                  <ProfitTimeframePicker
                    current={String(targetMarginPct)}
                    options={MARGIN_TARGET_OPTIONS}
                    paramName="marginTarget"
                  />
                </div>

                {profitMarginPct === null ? (
                  <p className="mt-1 text-xs text-[#6b705c]">
                    No invoices {profitTimeframeLabel.toLowerCase()}.
                  </p>
                ) : meetsProfitTarget ? (
                  <p className="mt-0.5 text-3xl font-bold text-green-700 sm:text-2xl">
                    Already met
                  </p>
                ) : targetPricePerInvoice !== null ? (
                  <p className="mt-0.5 text-3xl font-bold sm:text-2xl">
                    {formatCurrencyPrecise(targetPricePerInvoice)}
                    <span className="text-xs font-normal text-[#6b705c]">
                      {" "}
                      / visit
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#6b705c]">
                    Not enough cost data logged yet.
                  </p>
                )}
              </div>
            </div>
          </div>

              </div>
            )}

            {tab === "visits" && (
              <section className="rounded-2xl bg-white p-5 shadow">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">All visits</h2>
                  <div className="flex flex-wrap gap-2 text-sm">
                    {(
                      [
                        ["all", "All visits"],
                        ["attention", "Needs attention"],
                        ["unpaid", "Unpaid"],
                        ["low-margin", "Low margin"],
                      ] as const
                    ).map(([key, label]) => {
                      const base = customerTabHref(decodedId, currentSearchParams, "visits");
                      const href = key === "all" ? base : `${base}&show=${key}`;
                      return (
                        <Link
                          key={key}
                          href={href}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                            visitFilter === key
                              ? "bg-[#174734] text-white"
                              : "border border-[#d8d3c6] text-[#174734]"
                          }`}
                        >
                          {label}
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {shownVisitRows.length === 0 ? (
                  <p className="mt-4 text-sm text-[#6b705c]">No visits match this filter.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[980px] border-collapse text-sm">
                      <thead>
                        <tr className="text-left text-[11px] uppercase tracking-wide text-[#6b705c]">
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Date</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Service</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Crew</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">On site</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Invoice</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Payment</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2 text-right">Billed</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2 text-right">Cost</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2 text-right">Profit</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2 text-right">Margin</th>
                          <th className="border-b-2 border-[#e4dfd0] px-2.5 py-2">Flags</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownVisitRows.map((row) => {
                          const rowTier = row.margin === null ? null : marginTier(row.margin);
                          const profitColor =
                            rowTier === null
                              ? "text-[#6b705c]"
                              : rowTier === "good"
                                ? "text-green-700"
                                : rowTier === "low"
                                  ? "text-orange-700"
                                  : "text-[#174734]";
                          const notDueYet =
                            (row.state === "unpaid" || row.state === "partial") && !row.overdue;
                          const payLabel = notDueYet
                            ? "Not due yet"
                            : row.state === "paid"
                              ? "Paid"
                              : row.state === "partial"
                                ? "Partly paid"
                                : row.state === "unpaid"
                                  ? "Unpaid"
                                  : "-";
                          const payClass =
                            row.state === "paid"
                              ? "bg-green-100 text-green-800"
                              : notDueYet
                                ? "bg-slate-100 text-slate-700"
                                : "bg-amber-100 text-amber-800";
                          return (
                            <tr key={row.visitId} className="border-b border-[#f0eee6]">
                              <td className="whitespace-nowrap px-2.5 py-3">
                                <Link href={visitHref(row.visitId)} className="font-bold underline">
                                  {formatDate(row.startAt)}
                                </Link>
                              </td>
                              <td className="px-2.5 py-3">
                                {row.title ?? "Visit"}
                                {!row.completed && (
                                  <span className="ml-2 text-xs text-[#6b705c]">not completed</span>
                                )}
                              </td>
                              <td className="px-2.5 py-3 text-[#4d5242]">
                                {row.crew.length > 0 ? row.crew.join(", ") : "-"}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-3">
                                {formatMinutesShort(row.minutes)}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-3">
                                {row.invoiceNumber ?? (row.hasInvoice ? "Linked" : "None this month")}
                                {row.shared && (
                                  <span className="ml-1 text-[11px] text-[#6b705c]">(split)</span>
                                )}
                              </td>
                              <td className="px-2.5 py-3">
                                {payLabel !== "-" ? (
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${payClass}`}>
                                    {payLabel}
                                  </span>
                                ) : (
                                  "-"
                                )}
                              </td>
                              <td className="px-2.5 py-3 text-right">
                                {row.billed !== null ? formatCurrencyPrecise(row.billed) : "-"}
                              </td>
                              <td className="px-2.5 py-3 text-right">
                                {row.cost !== null && row.cost > 0
                                  ? formatCurrencyPrecise(row.cost)
                                  : row.tracked
                                    ? "-"
                                    : "Not tracked"}
                              </td>
                              <td className={`px-2.5 py-3 text-right font-extrabold ${profitColor}`}>
                                {row.profit !== null ? formatCurrencyPrecise(row.profit) : "-"}
                              </td>
                              <td className={`px-2.5 py-3 text-right font-bold ${profitColor}`}>
                                {row.margin !== null ? `${row.margin}%` : "-"}
                                {rowTier === "good" && (
                                  <span className="ml-1.5 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-800">
                                    Good margin
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-3 text-xs text-amber-800">
                                {row.flags.join(", ")}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {visitFilter === "all" && (
                        <tfoot>
                          <tr className="bg-[#f7f6f1] font-extrabold">
                            <td className="px-2.5 py-3" colSpan={6}>
                              Totals (billed for {visitTotals.visitCount} completed visits; cost,
                              profit and margin for the {visitTotals.trackedCount} tracked since{" "}
                              {PROFIT_TRACKING_START_LABEL})
                            </td>
                            <td className="px-2.5 py-3 text-right">
                              {formatCurrencyPrecise(visitTotals.billedAll)}
                            </td>
                            <td className="px-2.5 py-3 text-right">
                              {formatCurrencyPrecise(visitTotals.trackedCost)}
                            </td>
                            <td className="px-2.5 py-3 text-right text-green-700">
                              {formatCurrencyPrecise(visitTotals.trackedProfit)}
                            </td>
                            <td className="px-2.5 py-3 text-right text-green-700">
                              {visitTotals.trackedMargin !== null ? `${visitTotals.trackedMargin}%` : "-"}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}

            {tab === "visits" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Next Visit</h2>

              {nextVisit ? (
                <details className="mt-3 rounded-xl border border-[#e7e2d5] px-3 py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {formatVisitDateTime(nextVisit.start_at)}
                        {nextVisit.title ? ` — ${nextVisit.title}` : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${visitStatusBadge(
                          nextVisit.visit_status
                        )}`}
                      >
                        {nextVisit.visit_status || "Unknown"}
                      </span>

                      <p className="text-sm font-bold">
                        {formatCurrencyPrecise(
                          visitDisplayTotalMap.get(nextVisit.jobber_visit_id) ?? 0
                        )}
                      </p>
                    </div>
                  </summary>

                  <div className="mt-4 border-t border-[#f0eee6] pt-4">
                    <VisitCostForm
                      visit={nextVisit}
                      materialsList={materialsList}
                      equipmentList={equipmentList}
                      visitUsageMap={visitUsageMap}
                      visitEquipmentUsageSet={visitEquipmentUsageSet}
                      pageEquipmentIds={pageEquipmentIds}
                    />
                  </div>
                </details>
              ) : (
                <p className="mt-3 rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                  No upcoming visit scheduled.
                </p>
              )}
            </section>
            )}

                <p className="mt-3 text-sm text-[#6b705c]">
                  Cost and profit tracking started in {PROFIT_TRACKING_START_LABEL}, so earlier
                  visits show billing only. Visits with no costs logged are left out of profit
                  and margin. Click a date to open that visit with its invoice, payment, costs,
                  crew, photos and messages in one place. Edit materials and equipment in the
                  list below.
                </p>
              </section>
            )}

            {tab === "visits" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Past Visits</h2>

              <div className="mt-3 space-y-2">
                {pastVisitsPagination.pageItems.length > 0 ? (
                  pastVisitsPagination.pageItems.map((visit) => (
                    <details
                      key={visit.jobber_visit_id}
                      className="rounded-xl border border-[#e7e2d5] px-3 py-2"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">
                            {formatVisitDateTime(visit.start_at)}
                            {visit.title ? ` — ${visit.title}` : ""}
                          </p>
                          {(visitDisplayDurationMap.get(visit.jobber_visit_id) ||
                            (visitAssignedNamesMap.get(visit.jobber_visit_id)
                              ?.length ?? 0) > 0) && (
                            <p className="text-xs text-[#6b705c]">
                              {visitDisplayDurationMap.get(visit.jobber_visit_id) && (
                                <>
                                  {visitDisplayDurationMap.get(visit.jobber_visit_id)!
                                    .source === "own"
                                    ? "⏱"
                                    : "🛠"}{" "}
                                  {formatDurationMinutes(
                                    visitDisplayDurationMap.get(visit.jobber_visit_id)!
                                      .minutes
                                  )}{" "}
                                  {visitDisplayDurationMap.get(visit.jobber_visit_id)!
                                    .source === "own"
                                    ? "on site"
                                    : "logged"}
                                </>
                              )}
                              {visitDisplayDurationMap.get(visit.jobber_visit_id) &&
                              (visitAssignedNamesMap.get(visit.jobber_visit_id)
                                ?.length ?? 0) > 0
                                ? " · "
                                : ""}
                              {(visitAssignedNamesMap.get(visit.jobber_visit_id)
                                ?.length ?? 0) > 0 &&
                                visitAssignedNamesMap
                                  .get(visit.jobber_visit_id)!
                                  .join(", ")}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${visitStatusBadge(
                              visit.visit_status
                            )}`}
                          >
                            {visit.visit_status || "Unknown"}
                          </span>

                          <p className="text-sm font-bold">
                            {formatCurrencyPrecise(
                              visitDisplayTotalMap.get(visit.jobber_visit_id) ?? 0
                            )}
                          </p>
                        </div>
                      </summary>

                      <div className="mt-4 border-t border-[#f0eee6] pt-4">
                        <VisitCostBreakdownSection
                          breakdown={visitCostBreakdownMap.get(
                            visit.jobber_visit_id
                          )}
                        />
                      </div>

                      <div className="mt-4 border-t border-[#f0eee6] pt-4">
                        <VisitCostForm
                          visit={visit}
                          materialsList={materialsList}
                          equipmentList={equipmentList}
                          visitUsageMap={visitUsageMap}
                          visitEquipmentUsageSet={visitEquipmentUsageSet}
                          pageEquipmentIds={pageEquipmentIds}
                        />
                      </div>
                    </details>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No past visits found.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={pastVisitsPagination.currentPage}
                totalPages={pastVisitsPagination.totalPages}
                totalCount={pastVisitsPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="visitsPage"
                searchParams={currentSearchParams}
                itemLabel="visit"
              />
            </section>
            )}

            {tab === "visits" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Upcoming Visits</h2>

              <div className="mt-3 space-y-2">
                {upcomingVisitsPagination.pageItems.length > 0 ? (
                  upcomingVisitsPagination.pageItems.map((visit) => (
                    <div
                      key={visit.jobber_visit_id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#e7e2d5] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">
                          {formatVisitDateTime(visit.start_at)}
                          {visit.title ? ` — ${visit.title}` : ""}
                        </p>
                      </div>

                      <span
                        className={`w-fit shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${visitStatusBadge(
                          visit.visit_status
                        )}`}
                      >
                        {visit.visit_status || "Unknown"}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No upcoming visits scheduled.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={upcomingVisitsPagination.currentPage}
                totalPages={upcomingVisitsPagination.totalPages}
                totalCount={upcomingVisitsPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="upcomingVisitsPage"
                searchParams={currentSearchParams}
                itemLabel="visit"
              />
            </section>
            )}

            {tab === "invoices" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Payment History</h2>

              <div className="mt-3 space-y-2">
                {paymentsPagination.pageItems.length > 0 ? (
                  paymentsPagination.pageItems.map((payment) => {
                    // Native invoices are mirrored into jobber_invoices
                    // under a synthetic "native-<uuid>" id (see
                    // lib/payments.ts's mirrorNativeInvoicePayment) --
                    // unwrap it back to the real invoice id so this can
                    // both look up the invoice number from nativeInvoices
                    // (invoices[] above only has real Jobber invoices,
                    // which never matches these) and link to the PDF
                    // route below. A real Jobber-synced payment has
                    // nothing to link to -- that invoice/receipt lives in
                    // Jobber itself, not in this app.
                    const isNativePayment =
                      payment.jobber_invoice_id.startsWith("native-");
                    const nativeInvoiceId = isNativePayment
                      ? payment.jobber_invoice_id.slice("native-".length)
                      : null;

                    const invoiceNumber = isNativePayment
                      ? nativeInvoices.find(
                          (invoice) => invoice.invoiceId === nativeInvoiceId
                        )?.invoiceNumber
                      : invoices.find(
                          (invoice) => invoice.id === payment.jobber_invoice_id
                        )?.invoiceNumber;

                    const tip = toNumber(payment.tip_amount);
                    const isRefundRow = toNumber(payment.amount) < 0;
                    // Jobber marks the original payment itself REFUNDED; a refund
                    // taken through this app is a separate negative row.
                    const refunded = !isRefundRow && /refund/i.test(payment.transaction_status ?? "");
                    const stripePaymentIntentId = payment.jobber_payment_id.startsWith("native-payment-")
                      ? payment.jobber_payment_id.slice("native-payment-".length)
                      : null;
                    const refundedSoFar = stripePaymentIntentId
                      ? payments
                          .filter((p) => p.jobber_payment_id === `native-refund-${stripePaymentIntentId}`)
                          .reduce((sum, p) => sum + Math.abs(toNumber(p.amount)), 0)
                      : 0;
                    const refundable = Math.round((toNumber(payment.amount) - refundedSoFar) * 100) / 100;
                    const showRefund =
                      canRefund &&
                      stripePaymentIntentId !== null &&
                      !isRefundRow &&
                      !refunded &&
                      refundable > 0;
                    const jobberPaymentAgeDays = payment.payment_date
                      ? Math.floor(
                          (new Date(`${todayPhoenix}T00:00:00Z`).getTime() -
                            new Date(`${toDateOnly(payment.payment_date)}T00:00:00Z`).getTime()) /
                            86400000
                        )
                      : 9999;
                    const jobberRefundHint =
                      canRefund &&
                      stripePaymentIntentId === null &&
                      !payment.jobber_invoice_id.startsWith("native-") &&
                      !isRefundRow &&
                      !refunded &&
                      jobberPaymentAgeDays <= 90;

                    const rowContent = (
                      <>
                        <div className="min-w-0">
                          <p className="text-sm font-bold">
                            {formatDate(payment.payment_date)}
                            {invoiceNumber
                              ? ` — Invoice #${invoiceNumber}`
                              : ""}
                          </p>

                          <p className="text-xs text-[#6b705c]">
                            {payment.payment_method || "Unknown method"}
                            {(refunded || isRefundRow) && (
                              <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                                {isRefundRow ? "Refund" : "Refunded"}
                              </span>
                            )}
                            {refundedSoFar > 0 && !isRefundRow && (
                              <span className="ml-1 text-red-700">
                                · {formatCurrencyPrecise(refundedSoFar)} refunded
                              </span>
                            )}
                            {tip > 0 && !refunded && (
                              <span className="text-green-700">
                                {" "}
                                · {formatCurrencyPrecise(tip)} tip
                              </span>
                            )}
                          </p>
                        </div>

                        <p
                          className={`shrink-0 text-sm font-bold ${
                            isRefundRow
                              ? "text-red-700"
                              : refunded
                                ? "text-[#6b705c] line-through"
                                : "text-green-700"
                          }`}
                        >
                          {formatCurrencyPrecise(payment.amount)}
                        </p>
                      </>
                    );

                    const rowElement = nativeInvoiceId ? (
                      <a
                        href={`/api/invoices/${nativeInvoiceId}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f6f1] px-3 py-2 transition hover:bg-[#efeee4]"
                        title="View the invoice/receipt PDF"
                      >
                        {rowContent}
                      </a>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f6f1] px-3 py-2">
                        {rowContent}
                      </div>
                    );

                    return (
                      <div key={payment.jobber_payment_id}>
                        {rowElement}
                        {showRefund && stripePaymentIntentId && (
                          <div className="mt-1 flex justify-end">
                            <RefundButton
                              jobberClientId={decodedId}
                              paymentRecordId={payment.jobber_payment_id}
                              maxAmount={refundable}
                            />
                          </div>
                        )}
                        {jobberRefundHint && (
                          <p className="mt-1 text-right text-[11px] text-[#6b705c]">
                            Taken before we moved to this system, so it can&apos;t be refunded from here.
                          </p>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No payments recorded yet.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={paymentsPagination.currentPage}
                totalPages={paymentsPagination.totalPages}
                totalCount={paymentsPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="paymentsPage"
                searchParams={currentSearchParams}
                itemLabel="payment"
              />
            </section>
            )}

            {tab === "invoices" && <EarlierRecords clientId={decodedId} kind="invoice" />}

            {tab === "invoices" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">Autopay</h2>

              <div className="mt-3 rounded-xl bg-[#f7f6f1] px-3 py-3">
                {autopayPaymentMethod?.stripePaymentMethodId ? (
                  <>
                    <p className="text-sm font-bold">
                      {methodLabel(
                        autopayPaymentMethod.methodType,
                        autopayPaymentMethod.cardBrand,
                        autopayPaymentMethod.cardLast4 ?? "----"
                      )}
                    </p>
                    <p className="mt-1 text-xs text-[#6b705c]">
                      Autopay is{" "}
                      <span
                        className={
                          autopayPaymentMethod.autopayEnabled
                            ? "font-semibold text-green-700"
                            : "font-semibold text-[#9c7a20]"
                        }
                      >
                        {autopayPaymentMethod.autopayEnabled ? "on" : "off"}
                      </span>
                      .
                    </p>

                    <form
                      action={toggleAutopay.bind(
                        null,
                        decodedId,
                        !autopayPaymentMethod.autopayEnabled
                      )}
                      className="mt-3"
                    >
                      <button
                        type="submit"
                        className="rounded-lg border border-[#d8d3c6] bg-white px-3 py-1.5 text-xs font-bold text-[#6b705c] transition hover:border-[#d4af37]"
                      >
                        {autopayPaymentMethod.autopayEnabled
                          ? "Turn off autopay"
                          : "Turn on autopay"}
                      </button>
                    </form>

                    <AutopayScheduleForm
                      jobberClientId={decodedId}
                      timing={autopayPaymentMethod.schedule.timing}
                      dayOfMonth={autopayPaymentMethod.schedule.dayOfMonth}
                      delayDays={autopayPaymentMethod.schedule.delayDays}
                    />

                    <UpdateCardLinkButton
                      jobberClientId={decodedId}
                      link={
                        autopayPaymentMethod.enrollmentToken
                          ? `${await getBaseUrl()}/autopay/${autopayPaymentMethod.enrollmentToken}`
                          : null
                      }
                      hasEmail={Boolean(email)}
                      hasPhone={Boolean(phone)}
                    />
                  </>
                ) : autopayPaymentMethod?.enrollmentToken ? (
                  <>
                    <p className="text-sm text-[#6b705c]">
                      No card saved yet. Send this link to have the
                      customer add one:
                    </p>
                    <p className="mt-2 break-all rounded-lg bg-white px-3 py-2 text-xs font-mono text-[#174734]">
                      /autopay/{autopayPaymentMethod.enrollmentToken}
                    </p>
                    <EmailAutopayLinkButton jobberClientId={decodedId} />
                  </>
                ) : (
                  <>
                    <p className="text-sm text-[#6b705c]">
                      No autopay enrollment started for this customer.
                    </p>
                    <form action={generateAutopayLink.bind(null, decodedId)} className="mt-3">
                      <button
                        type="submit"
                        className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246]"
                      >
                        Get autopay link
                      </button>
                    </form>
                    <EmailAutopayLinkButton jobberClientId={decodedId} />
                  </>
                )}
              </div>
            </section>
            )}

            {tab === "invoices" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">
                Past Invoices
              </h2>
              <div className="mt-3 space-y-2">
                {invoicesPagination.pageItems.length > 0 ? (
                  invoicesPagination.pageItems.map((row) => {
                    if (row.kind === "jobber") {
                      const invoice = row.invoice;
                      const cost = invoiceCosts.get(invoice.id);
                      const profit = cost
                        ? toNumber(cost.estimated_profit)
                        : null;

                      const content = (
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">
                              Invoice #{invoice.invoiceNumber ?? "—"}
                              {invoice.subject ? ` — ${invoice.subject}` : ""}
                            </p>

                            <p className="text-xs text-[#6b705c]">
                              Issued {formatDate(invoice.issuedDate)}
                            </p>

                            {cost && (
                              <p className="mt-1 text-xs text-[#6b705c]">
                                {formatCurrencyPrecise(cost.direct_cost)} direct
                                {" + "}
                                {formatCurrencyPrecise(cost.overhead_allocated)}{" "}
                                overhead
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                                  invoice.invoiceStatus
                                )}`}
                              >
                                {formatStatus(invoice.invoiceStatus)}
                              </span>

                              <p className="text-sm font-bold">
                                {formatCurrency(invoice.total)}
                              </p>
                            </div>

                            {profit !== null && (
                              <p
                                className={`text-xs font-bold ${
                                  profit >= 0
                                    ? "text-green-700"
                                    : "text-red-600"
                                }`}
                              >
                                {formatCurrencyPrecise(profit)} profit
                              </p>
                            )}
                          </div>
                        </div>
                      );

                      return (
                        <div
                          key={invoice.id}
                          className="overflow-hidden rounded-xl border border-[#e7e2d5]"
                        >
                          <div className="px-3 py-2">{content}</div>
                        </div>
                      );
                    }

                    const invoice = row.invoice;

                    return (
                      <details
                        key={invoice.invoiceId}
                        className="rounded-xl border border-[#e7e2d5] px-3 py-2"
                      >
                        <summary className="flex cursor-pointer list-none flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">
                              Invoice #{invoice.invoiceNumber ?? "—"}
                            </p>

                            <p className="text-xs text-[#6b705c]">
                              {invoice.dueDate
                                ? `Due ${formatDate(invoice.dueDate)}`
                                : "No due date"}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                                invoice.status
                              )}`}
                            >
                              {formatStatus(invoice.status)}
                            </span>

                            <p className="text-sm font-bold">
                              {invoice.total !== null
                                ? formatCurrency(invoice.total)
                                : "—"}
                            </p>
                          </div>
                        </summary>

                        <div className="mt-3 space-y-3 border-t border-[#f0eee6] pt-3">
                          {invoice.lineItems.length > 0 ? (
                            <div className="space-y-1">
                              {invoice.lineItems.map((item, index) => (
                                <div
                                  key={index}
                                  className="flex items-start justify-between gap-3 text-sm"
                                >
                                  <span className="min-w-0 text-[#174734]">
                                    {item.description}
                                    {item.quantity !== 1
                                      ? ` × ${formatNumber(item.quantity)}`
                                      : ""}
                                  </span>
                                  <span className="shrink-0 font-semibold">
                                    {formatCurrency(item.lineTotal)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-[#6b705c]">
                              No line items on file.
                            </p>
                          )}

                          {invoice.payment ? (
                            <div className="rounded-lg bg-[#f7f6f1] px-3 py-2 text-sm">
                              <p className="font-semibold text-[#174734]">
                                Paid {formatCurrencyPrecise(invoice.payment.amount)}
                                {invoice.payment.paymentDate
                                  ? ` on ${formatDate(invoice.payment.paymentDate)}`
                                  : ""}
                              </p>
                              {invoice.payment.tipAmount > 0 && (
                                <p className="mt-1 text-xs text-[#9c7a20]">
                                  Includes a{" "}
                                  {formatCurrencyPrecise(invoice.payment.tipAmount)}{" "}
                                  tip
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs text-[#6b705c]">
                              Not paid yet.
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3">
                            <a
                              href={`/api/invoices/${invoice.invoiceId}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-semibold text-[#174734] underline underline-offset-2 hover:text-[#226246]"
                            >
                              View invoice PDF
                            </a>

                            <ResendInvoiceButton
                              jobberClientId={decodedId}
                              invoiceId={invoice.invoiceId}
                            />

                            {invoice.status !== "paid" &&
                              invoice.status !== "void" &&
                              autopayPaymentMethod?.autopayEnabled &&
                              autopayPaymentMethod?.stripePaymentMethodId && (
                                <ChargeCardButton
                                  jobberClientId={decodedId}
                                  invoiceId={invoice.invoiceId}
                                  total={invoice.total}
                                  cardLast4={autopayPaymentMethod.cardLast4}
                                  methodType={autopayPaymentMethod.methodType}
                                />
                              )}

                            {invoice.status !== "paid" &&
                              invoice.status !== "void" && (
                                <div className="ml-auto">
                                  <MarkPaidButton
                                    jobberClientId={decodedId}
                                    invoiceId={invoice.invoiceId}
                                  />
                                </div>
                              )}
                          </div>
                        </div>
                      </details>
                    );
                  })
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No invoices found.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={invoicesPagination.currentPage}
                totalPages={invoicesPagination.totalPages}
                totalCount={invoicesPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="invoicesPage"
                searchParams={currentSearchParams}
                itemLabel="invoice"
              />
            </section>
            )}

            {tab === "jobs" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">
                Past Jobs
              </h2>

              <div className="mt-3 space-y-2">
                {jobsPagination.pageItems.length > 0 ? (
                  jobsPagination.pageItems.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-xl border border-[#e7e2d5] px-3 py-2"
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">
                            Job #{job.jobNumber ?? "—"}
                            {job.title ? ` — ${job.title}` : ""}
                          </p>

                          <p className="text-xs text-[#6b705c]">
                            {formatDate(job.startAt)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`w-fit rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                              job.jobStatus
                            )}`}
                          >
                            {formatStatus(job.jobStatus)}
                          </span>

                          <p className="text-sm font-bold">
                            {formatCurrency(job.total)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-3 border-t border-[#f0eee6] pt-2">
                        <Link
                          href={`/jobs/${encodeURIComponent(job.id)}/edit`}
                          className="text-xs font-semibold text-[#9c7a20] hover:underline"
                        >
                          Manage →
                        </Link>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No jobs found.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={jobsPagination.currentPage}
                totalPages={jobsPagination.totalPages}
                totalCount={jobsPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="jobsPage"
                searchParams={currentSearchParams}
                itemLabel="job"
              />
            </section>
            )}

            {tab === "jobs" && (
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="text-lg font-bold">
                Past Quotes
              </h2>

              <div className="mt-3 space-y-2">
                {quotesPagination.pageItems.length > 0 ? (
                  quotesPagination.pageItems.map((quote) => {
                    const quotePrice = formatQuotePrice(quote);

                    const content = (
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">
                            Quote #{quote.quoteNumber ?? "—"}
                            {quote.title ? ` — ${quote.title}` : ""}
                          </p>

                          <p className="text-xs text-[#6b705c]">
                            Created {formatDate(quote.createdAt)}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end sm:gap-1">
                          {quotePrice ? (
                            <span className="text-sm font-bold text-[#174734]">
                              {quotePrice}
                            </span>
                          ) : null}

                          <span
                            className={`w-fit shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClasses(
                              quote.quoteStatus
                            )}`}
                          >
                            {formatStatus(quote.quoteStatus)}
                          </span>
                        </div>
                      </div>
                    );

                    if (quote.jobberWebUri) {
                      return (
                        <a
                          key={quote.id}
                          href={quote.jobberWebUri}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-xl border border-[#e7e2d5] px-3 py-2 transition hover:border-[#d4af37]"
                        >
                          {content}
                        </a>
                      );
                    }

                    return (
                      <div
                        key={quote.id}
                        className="rounded-xl border border-[#e7e2d5] px-3 py-2"
                      >
                        {content}
                      </div>
                    );
                  })
                ) : (
                  <p className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
                    No quotes found.
                  </p>
                )}
              </div>

              <Pagination
                currentPage={quotesPagination.currentPage}
                totalPages={quotesPagination.totalPages}
                totalCount={quotesPagination.totalCount}
                pageSize={LIST_PAGE_SIZE}
                paramName="quotesPage"
                searchParams={currentSearchParams}
                itemLabel="quote"
              />
            </section>
            )}
          </>
        </div>
      </div>
    </main>
  );
}
