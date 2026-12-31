// Asking customers for a Google review (Ryan, 2026-12-31): who's ready to be
// asked, sending the ask, and who has already left one. Rules in
// lib/reviewAsksLogic.ts, table customer_reviews (migration 175).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { selectByIds } from "@/lib/selectByIds";
import { getBusiness } from "@/lib/business";
import { reviewAskMessage } from "@/lib/customerMessages";
import { sendManualEmail, sendManualSms } from "@/lib/notifications";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { phoenixToday } from "@/lib/phoenixDate";
import { customerServiceName } from "@/lib/serviceNames";
import { canAsk, type ReviewStatus } from "@/lib/reviewAsksLogic";

const COLUMNS = "jobber_client_id, left_review, reviewer_name, never_ask, skipped_visit_id, last_asked_at";
export const REVIEW_LINK = "https://go.valleyturfrevival.com/r/review";

// Missing table (migration not run yet) reads as nobody marked.
export async function loadReviewStatuses(): Promise<{ rows: ReviewStatus[]; ready: boolean }> {
  const { data, error } = await fetchAllRows<ReviewStatus>((from, to) =>
    supabaseServer.from("customer_reviews").select(COLUMNS).order("jobber_client_id").range(from, to)
  );
  if (error) console.error("Customer reviews lookup failed:", error.message);
  return { rows: error ? [] : data, ready: !error };
}

export async function loadReviewStatus(clientId: string): Promise<ReviewStatus | null> {
  const { data, error } = await supabaseServer.from("customer_reviews").select(COLUMNS).eq("jobber_client_id", clientId).maybeSingle();
  if (error) console.error("Customer review lookup failed:", error.message);
  return (data as ReviewStatus | null) ?? null;
}

export async function saveReviewStatus(
  clientId: string,
  changes: Partial<Omit<ReviewStatus, "jobber_client_id">> & { last_asked_by?: string; review_text?: string },
  actorName: string
): Promise<string | null> {
  const { error } = await supabaseServer
    .from("customer_reviews")
    .upsert({ jobber_client_id: clientId, ...changes, updated_by_name: actorName, updated_at: new Date().toISOString() }, { onConflict: "jobber_client_id" });
  if (!error) return null;
  if (/review_text/.test(error.message)) return "Run migration 177 in Supabase first.";
  return /customer_reviews/.test(error.message) ? "Run migration 175 in Supabase first." : error.message;
}

export async function reviewLink(): Promise<string> {
  const { data } = await supabaseServer.from("review_request_settings").select("google_review_url").eq("id", 1).maybeSingle();
  return (data?.google_review_url as string | null)?.trim() || REVIEW_LINK;
}

export type ReadyToAsk = {
  clientId: string;
  name: string;
  visitId: string;
  visitDay: string;
  service: string;
  // Worth a look before asking.
  wroteSince: boolean;
  overdue: boolean;
  lowRating: number | null;
  message: string;
};

type VisitRow = { jobber_visit_id: string; jobber_client_id: string; title: string | null; start_at: string };
type CustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  notifications_opted_out: boolean | null;
  review_requests_enabled: boolean | null;
  permanently_canceled_at: string | null;
};

// Customers we finished a visit for in the last `days`, newest first, who
// haven't left a review or been asked in the past year.
export async function loadReadyToAsk(statuses: ReviewStatus[], days = 30): Promise<ReadyToAsk[]> {
  const now = new Date();
  const { data: visits, error } = await fetchAllRows<VisitRow>((from, to) =>
    supabaseServer
      .from("jobber_visits")
      .select("jobber_visit_id, jobber_client_id, title, start_at")
      .ilike("visit_status", "completed")
      .gte("start_at", new Date(now.getTime() - days * 86_400_000).toISOString())
      .lte("start_at", now.toISOString())
      .not("jobber_client_id", "is", null)
      .order("start_at", { ascending: false })
      .order("jobber_visit_id")
      .range(from, to)
  );
  if (error) throw new Error(`Couldn't load finished visits: ${error.message}`);

  const statusById = new Map(statuses.map((status) => [status.jobber_client_id, status]));
  const latest = new Map<string, VisitRow>();
  for (const visit of visits) if (!latest.has(visit.jobber_client_id)) latest.set(visit.jobber_client_id, visit);
  const open = [...latest.values()].filter((visit) => canAsk(statusById.get(visit.jobber_client_id), visit.jobber_visit_id, now));
  if (open.length === 0) return [];

  const ids = open.map((visit) => visit.jobber_client_id);
  const oldest = open[open.length - 1].start_at;
  const [customers, replies, ratings, outstanding, business, url] = await Promise.all([
    selectByIds<CustomerRow>(
      "customers",
      "jobber_client_id, full_name, company_name, phone, email, notifications_opted_out, review_requests_enabled, permanently_canceled_at",
      "jobber_client_id",
      ids
    ),
    selectByIds<{ jobber_client_id: string; created_at: string }>("contact_history", "jobber_client_id, created_at", "jobber_client_id", ids, (query) =>
      query.eq("direction", "inbound").gte("created_at", oldest)
    ),
    selectByIds<{ jobber_client_id: string; score: number }>("invoice_ratings", "jobber_client_id, score", "jobber_client_id", ids, (query) => query.lte("score", 3).gte("created_at", oldest)),
    fetchOutstandingInvoices(),
    getBusiness(),
    reviewLink(),
  ]);
  if (customers.error) throw new Error(`Couldn't load customers: ${customers.error}`);

  const customerById = new Map(customers.rows.map((customer) => [customer.jobber_client_id, customer]));
  const today = phoenixToday();
  const overdue = new Set(outstanding.filter((invoice) => invoice.due_date && invoice.due_date.slice(0, 10) < today).map((invoice) => invoice.jobber_client_id));

  return open.flatMap((visit) => {
    const customer = customerById.get(visit.jobber_client_id);
    if (!customer || customer.notifications_opted_out || customer.review_requests_enabled === false || customer.permanently_canceled_at) return [];
    if (!customer.phone?.trim() && !customer.email?.trim()) return [];
    const name = customer.full_name || customer.company_name || "Unnamed Customer";
    return [
      {
        clientId: visit.jobber_client_id,
        name,
        visitId: visit.jobber_visit_id,
        visitDay: phoenixToday(new Date(visit.start_at)),
        service: customerServiceName(visit.title),
        wroteSince: replies.rows.some((reply) => reply.jobber_client_id === visit.jobber_client_id && reply.created_at > visit.start_at),
        overdue: overdue.has(visit.jobber_client_id),
        lowRating: ratings.rows.find((rating) => rating.jobber_client_id === visit.jobber_client_id)?.score ?? null,
        message: reviewAskMessage({ name, business: business.name, owner: business.ownerFirstName, url }),
      },
    ];
  });
}

// One message: a text if there's a number, otherwise an email.
export async function askForReview(
  clientId: string,
  message: string | null,
  actor: { id?: string; name: string }
): Promise<{ ok: true; by: "text" | "email" } | { ok: false; error: string }> {
  const { data: customer } = await supabaseServer
    .from("customers")
    .select("full_name, company_name, phone, email, notifications_opted_out, review_requests_enabled")
    .eq("jobber_client_id", clientId)
    .maybeSingle();
  if (!customer) return { ok: false, error: "Couldn't find this customer." };
  if (customer.notifications_opted_out) return { ok: false, error: "They opted out of messages." };
  if (customer.review_requests_enabled === false) return { ok: false, error: "They turned review requests off in their portal." };

  const phone = customer.phone?.trim();
  const email = customer.email?.trim();
  const business = await getBusiness();
  const name = (customer.full_name || customer.company_name) as string | null;
  const body = message?.trim() || reviewAskMessage({ name, business: business.name, owner: business.ownerFirstName, url: await reviewLink() });
  const from = { jobberClientId: clientId, createdByUserId: actor.id, createdByName: actor.name };

  // Saved first: if this can't be recorded, a second press would ask twice.
  const before = await loadReviewStatus(clientId);
  const saveError = await saveReviewStatus(clientId, { last_asked_at: new Date().toISOString(), last_asked_by: actor.name }, actor.name);
  if (saveError) return { ok: false, error: saveError };

  if (phone && (await sendManualSms({ toPhone: phone, body, ...from }))) return { ok: true, by: "text" };
  if (email && (await sendManualEmail({ toEmail: email, customerName: name, subject: `A quick favor from ${business.name}`, body, ...from }))) return { ok: true, by: "email" };

  await saveReviewStatus(clientId, { last_asked_at: before?.last_asked_at ?? null }, actor.name);
  return { ok: false, error: phone || email ? "It didn't send. Try again." : "No phone or email on file." };
}
