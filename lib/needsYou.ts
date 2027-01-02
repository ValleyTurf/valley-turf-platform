// Reads what's waiting on the business for the Dashboard (rules in
// lib/needsYouLogic.ts). Each part stands alone: one that fails to load is
// left out rather than taking the rest with it.
import "server-only";
import { disputeUrl, listDisputesToAnswer } from "@/lib/disputes";
import { disputeReason } from "@/lib/disputesLogic";
import { toNumber } from "@/lib/format";
import { isFinished } from "@/lib/jobListLogic";
import { loadLeadsAndQuotes } from "@/lib/leadsAndQuotes";
import { loadNeedsReply } from "@/lib/needsReply";
import { listMonthlyToSend } from "@/lib/monthlyInvoices";
import { buildNeeds, type Need } from "@/lib/needsYouLogic";
import type { OutstandingInvoice } from "@/lib/outstandingInvoices";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { listOpenMessages } from "@/lib/scheduledMessages";
import { selectByIds } from "@/lib/selectByIds";
import { serviceLabel } from "@/lib/serviceLabel";
import { supabaseServer } from "@/lib/supabase-server";
import { loadTasks, taskLine } from "@/lib/tasks";
import { listUnloggedCosts } from "@/lib/unloggedCosts";

// Older than this is history, not a to-do.
const LOOK_BACK_DAYS = 180;

type Row = { customer_name: string | null; title: string | null; start_at: string | null; completed_at: string | null; job_status?: string | null };
const asVisit = (row: Row) => ({
  name: row.customer_name ?? "Unnamed customer",
  service: serviceLabel(row.title) ?? "Visit",
  day: phoenixDayOf(row.start_at ?? row.completed_at ?? ""),
});

async function quietly<T>(what: string, load: () => Promise<T[]>): Promise<T[]> {
  try {
    return await load();
  } catch (error) {
    console.error(`Needs You: couldn't load ${what}:`, error);
    return [];
  }
}

async function loadReplies() {
  const waiting = await loadNeedsReply();
  const { rows } = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    waiting.map((thread) => thread.clientId),
  );
  const names = new Map(rows.map((row) => [row.jobber_client_id, row.full_name]));
  return waiting.map((thread) => ({ clientId: thread.clientId, name: names.get(thread.clientId) || "Unnamed customer", since: thread.since }));
}

async function loadOnHold() {
  const stuck = (await listOpenMessages()).filter((message) => message.status === "held" || message.status === "failed");
  const { rows } = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    stuck.map((message) => message.jobber_client_id),
  );
  const names = new Map(rows.map((row) => [row.jobber_client_id, row.full_name]));
  return stuck.map((message) => ({
    clientId: message.jobber_client_id,
    name: names.get(message.jobber_client_id) || "Unnamed customer",
    why: message.note ?? "Didn't go out",
  }));
}

// The same list as Create Invoices.
async function loadToInvoice(since: string): Promise<Row[]> {
  const { data, error } = await supabaseServer
    .from("jobber_visits")
    .select("customer_name, title, start_at, completed_at")
    .eq("visit_status", "COMPLETED")
    .is("jobber_invoice_id", null)
    .is("invoice_dismissed_at", null)
    .gte("completed_at", since)
    .order("completed_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as Row[];
}

// Booked before today, on a job that's still open, and nobody said it happened.
async function loadNotDone(since: string, today: string): Promise<Row[]> {
  const { data, error } = await supabaseServer
    .from("jobber_visits")
    .select("customer_name, title, start_at, completed_at, job_status")
    .gte("start_at", since)
    .lt("start_at", `${today}T00:00:00-07:00`)
    .is("completed_at", null)
    .not("visit_status", "ilike", "completed")
    .order("start_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data as Row[]).filter((row) => !isFinished(row.job_status ?? null));
}

// Costs are for finished work; one that hasn't happened has nothing to log.
async function loadNoCosts(): Promise<Row[]> {
  const visits = await listUnloggedCosts();
  const { rows, error } = await selectByIds<{ jobber_visit_id: string; visit_status: string | null; completed_at: string | null }>(
    "jobber_visits",
    "jobber_visit_id, visit_status, completed_at",
    "jobber_visit_id",
    visits.map((visit) => visit.jobber_visit_id),
  );
  if (error) throw new Error(error);
  const done = new Set(rows.filter((row) => row.completed_at || /completed/i.test(row.visit_status ?? "")).map((row) => row.jobber_visit_id));
  return visits
    .filter((visit) => done.has(visit.jobber_visit_id))
    .map((visit) => ({ ...visit, completed_at: null }))
    .sort((a, b) => (b.start_at ?? "").localeCompare(a.start_at ?? ""));
}

export async function loadNeeds(unpaid: Promise<OutstandingInvoice[]>): Promise<Need[]> {
  const today = phoenixToday();
  const now = new Date();
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000).toISOString();

  const [disputes, replies, onHold, leads, owed, toSend, toInvoice, noCosts, notDone, tasks] = await Promise.all([
    quietly("disputes", listDisputesToAnswer),
    quietly("replies", loadReplies),
    quietly("messages on hold", loadOnHold),
    quietly("leads", async () => (await loadLeadsAndQuotes({ leads: true, quotes: true })).people.filter((person) => person.needsYou)),
    quietly("unpaid invoices", () => unpaid),
    quietly("monthly invoices to send", listMonthlyToSend),
    quietly("visits to invoice", () => loadToInvoice(since)),
    quietly("job costs", loadNoCosts),
    quietly("past visits", () => loadNotDone(since, today)),
    quietly("tasks", async () => (await loadTasks()).tasks.filter((task) => !task.is_done)),
  ]);

  return buildNeeds({
    today,
    now,
    disputes: disputes.map((dispute) => ({
      name: dispute.customer_name ?? "A customer",
      amount: toNumber(dispute.amount),
      reason: disputeReason(dispute.reason),
      answerBy: dispute.respond_by ? phoenixDayOf(dispute.respond_by) : null,
      url: disputeUrl(dispute),
    })),
    replies,
    onHold,
    leads: leads.map((person) => ({ name: person.name, status: person.status })),
    unpaid: owed.map((invoice) => ({
      name: invoice.customer_name || "Unnamed Customer",
      clientId: invoice.jobber_client_id,
      amount: toNumber(invoice.outstanding_balance),
      due: invoice.due_date,
    })),
    toSend,
    toInvoice: toInvoice.map(asVisit),
    noCosts: noCosts.map(asVisit),
    notDone: notDone.map(asVisit),
    tasks: tasks.map((task) => ({ text: taskLine({ ...task, due_on: null }), due: task.due_on })),
  });
}
