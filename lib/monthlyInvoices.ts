// Makes the monthly invoice for customers set to get one (Jobs & Billing on
// their page), on the 1st, with the morning autopay job. The price is their
// recurring job's, once for the month. Rules are in lib/monthlyInvoiceLogic.ts.
//
// Kept safe to run again: the row in monthly_invoices_made is written before
// the invoice is, and can only exist once per customer per month.
import "server-only";
import { getBaseUrl } from "@/lib/baseUrl";
import { toNumber } from "@/lib/format";
import { sendInvoiceCopy } from "@/lib/invoiceDelivery";
import { createInvoice, type Invoice } from "@/lib/invoices";
import { fetchJobDetails } from "@/lib/jobberJob";
import {
  canBillMonthly,
  firstOfNextMonth,
  inWindow,
  isMonthlyMode,
  monthlyStep,
  monthlyTitle,
  monthOf,
  type MonthlyMode,
} from "@/lib/monthlyInvoiceLogic";
import { mirrorNativeInvoiceInJobberTables } from "@/lib/payments";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { sendPush } from "@/lib/webPush";
import { getUnreadMessageCount } from "@/lib/contactHistory";
import { fetchHoldsByClient } from "@/lib/vacationHoldData";

const MADE_BY = "Monthly invoice";

type Plan = { jobIds: string[]; lines: { description: string; unitPrice: number }[]; total: number };

async function monthlyPlan(clientId: string): Promise<Plan> {
  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select("jobber_job_id, recurrence_frequency")
    .eq("jobber_client_id", clientId)
    .eq("source", "native")
    .not("job_status", "in", "(archived,completed)")
    .not("recurrence_frequency", "is", null);
  if (error) throw new Error(error.message);

  const jobIds = (data ?? []).filter((job) => canBillMonthly(job.recurrence_frequency as string)).map((job) => job.jobber_job_id as string);
  const details = await Promise.all(jobIds.map(fetchJobDetails));
  const lines = details.flatMap((job) =>
    (job?.lineItems ?? [])
      .filter((item) => (item.unitPrice ?? 0) > 0)
      .map((item) => ({ description: item.name?.trim() || "Service", unitPrice: item.unitPrice as number })),
  );
  return { jobIds, lines, total: lines.reduce((sum, line) => sum + line.unitPrice, 0) };
}

async function billingAddress(clientId: string): Promise<{ name: string | null; address: string | null }> {
  const { data } = await supabaseServer
    .from("customers")
    .select("full_name, address_line_1, address_line_2, city, state, postal_code")
    .eq("jobber_client_id", clientId)
    .maybeSingle();
  const street = [data?.address_line_1, data?.address_line_2].filter(Boolean).join(", ");
  const city = [[data?.city, data?.state].filter(Boolean).join(", "), data?.postal_code].filter(Boolean).join(" ");
  return { name: (data?.full_name as string | null) ?? null, address: [street, city].filter(Boolean).join("\n") || null };
}

// The month's visits belong to this invoice, so they don't show up as finished
// visits still to invoice.
async function attachVisits(jobIds: string[], invoiceId: string, today: string): Promise<void> {
  if (jobIds.length === 0) return;
  const { error } = await supabaseServer
    .from("jobber_visits")
    .update({ jobber_invoice_id: `native-${invoiceId}`, updated_at: new Date().toISOString() })
    .in("jobber_job_id", jobIds)
    .gte("start_at", `${monthOf(today)}-01T00:00:00-07:00`)
    .lt("start_at", `${firstOfNextMonth(today)}T00:00:00-07:00`)
    .is("jobber_invoice_id", null)
    .is("invoice_dismissed_at", null);
  if (error) throw new Error(`Couldn't attach this month's visits: ${error.message}`);
}

async function mirror(invoice: Invoice, status: "draft" | "sent"): Promise<void> {
  await mirrorNativeInvoiceInJobberTables({
    invoiceId: invoice.id,
    jobberClientId: invoice.jobberClientId!,
    customerName: invoice.customerName,
    invoiceNumber: invoice.invoiceNumber,
    subject: invoice.message,
    status,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    total: invoice.total,
  });
}

type Result = { made: number; sent: number; errors: string[] };

async function billCustomer(clientId: string, mode: MonthlyMode, today: string, result: Result): Promise<void> {
  const month = monthOf(today);
  const { data: made, error } = await supabaseServer
    .from("monthly_invoices_made")
    .select("invoice_id")
    .eq("jobber_client_id", clientId)
    .eq("month", month)
    .maybeSingle();
  if (error) throw new Error(error.message);

  const plan = await monthlyPlan(clientId);
  if (made) {
    // A visit added since then is part of the same month.
    if (made.invoice_id) await attachVisits(plan.jobIds, made.invoice_id as string, today);
    return;
  }

  const { name, address } = await billingAddress(clientId);
  if (plan.total <= 0 && !inWindow(today)) return;
  if (plan.total <= 0) throw new Error("their recurring job has no price, or is closed.");

  const [{ data: existing, error: existingError }, holds] = await Promise.all([
    supabaseServer
      .from("invoices")
      .select("id, total")
      .eq("jobber_client_id", clientId)
      .neq("status", "void")
      .gte("issue_date", `${month}-01`)
      .lt("issue_date", firstOfNextMonth(today)),
    fetchHoldsByClient(`${month}-01`, [clientId]),
  ]);
  if (existingError) throw new Error(existingError.message);

  const step = monthlyStep(
    mode,
    plan.total,
    (existing ?? []).map((row) => ({ id: row.id as string, total: toNumber(row.total as number) })),
  );

  // Later in the month it only takes note of an invoice made by hand.
  if (step.do === "make" && !inWindow(today)) return;

  // Claim the month first. If another run already has, this fails.
  const { error: claimError } = await supabaseServer
    .from("monthly_invoices_made")
    .insert({ jobber_client_id: clientId, month, invoice_id: step.do === "skip" ? step.invoiceId : null });
  if (claimError) throw new Error(claimError.message);
  if (step.do === "skip") {
    await attachVisits(plan.jobIds, step.invoiceId, today);
    return;
  }

  const created = await createInvoice({
    jobberClientId: clientId,
    customerName: name,
    lineItems: plan.lines.map((line) => ({ ...line, quantity: 1 })),
    dueDate: today,
    message: monthlyTitle(name, today),
    serviceAddress: address,
    createdByUserId: null,
    createdByName: MADE_BY,
  });
  if (!created.ok) {
    await supabaseServer.from("monthly_invoices_made").delete().eq("jobber_client_id", clientId).eq("month", month);
    throw new Error(created.error);
  }
  const invoice = created.value;
  result.made += 1;
  await supabaseServer.from("monthly_invoices_made").update({ invoice_id: invoice.id }).eq("jobber_client_id", clientId).eq("month", month);
  await mirror(invoice, "draft");
  await attachVisits(plan.jobIds, invoice.id, today);

  // Anyone on hold this month is for a person to decide.
  const onHold = (holds.get(clientId) ?? []).some((hold) => hold.startDate < firstOfNextMonth(today));
  if (!step.send || onHold) return;

  // Not sent: it stays a draft, which Needs You on the Dashboard lists.
  const delivery = await sendInvoiceCopy(invoice, await getBaseUrl(), { sentByHand: true });
  if (!delivery.ok) throw new Error(`invoice ${invoice.invoiceNumber} was made but not sent. ${delivery.error}`);
  await supabaseServer.from("invoices").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", invoice.id);
  await mirror(invoice, "sent");
  result.sent += 1;
}

export async function makeMonthlyInvoices(today: string = phoenixToday()): Promise<Result> {
  const result: Result = { made: 0, sent: 0, errors: [] };
  const { data, error } = await supabaseServer.from("monthly_invoice_settings").select("jobber_client_id, mode");
  // Migration 182 hasn't been run: nobody is set to get one.
  if (error) return result;
  const clientIds = (data ?? []).map((row) => row.jobber_client_id as string);
  if (clientIds.length === 0) return result;

  // Someone on autopay is billed by it, never twice.
  const { data: cards, error: cardsError } = await supabaseServer
    .from("customer_payment_methods")
    .select("jobber_client_id")
    .in("jobber_client_id", clientIds)
    .eq("autopay_enabled", true)
    .not("stripe_payment_method_id", "is", null);
  if (cardsError) return { ...result, errors: [`Monthly invoices: ${cardsError.message}`] };
  const onAutopay = new Set((cards ?? []).map((row) => row.jobber_client_id as string));

  for (const row of data ?? []) {
    const clientId = row.jobber_client_id as string;
    if (onAutopay.has(clientId) || !isMonthlyMode(row.mode)) continue;
    try {
      await billCustomer(clientId, row.mode, today, result);
    } catch (problem) {
      const { name } = await billingAddress(clientId);
      const why = problem instanceof Error ? problem.message : String(problem);
      result.errors.push(`Monthly invoice for ${name ?? "a customer"}: ${why}`);
      await sendPush("autopay_failed", {
        title: `Monthly invoice: ${name ?? "a customer"}`,
        body: why.slice(0, 180),
        url: `/customers/${encodeURIComponent(clientId)}?tab=billing`,
        badgeCount: await getUnreadMessageCount().catch(() => 0),
      }).catch(() => undefined);
    }
  }
  return result;
}

// Customers billed this way have their own reminders (lib/invoiceReminders.ts).
export async function monthlyInvoiceClients(): Promise<Set<string>> {
  const { data } = await supabaseServer.from("monthly_invoice_settings").select("jobber_client_id");
  return new Set((data ?? []).map((row) => row.jobber_client_id as string));
}

// For the customer's page. Null when a monthly invoice isn't for them.
export async function loadMonthlyInvoice(
  clientId: string,
): Promise<{ mode: MonthlyMode | "off"; total: number; work: string; madeThisMonth: boolean } | null> {
  const [setting, made, plan] = await Promise.all([
    supabaseServer.from("monthly_invoice_settings").select("mode").eq("jobber_client_id", clientId).maybeSingle(),
    supabaseServer.from("monthly_invoices_made").select("month").eq("jobber_client_id", clientId).eq("month", monthOf(phoenixToday())).maybeSingle(),
    monthlyPlan(clientId).catch(() => null),
  ]);
  if (setting.error || !plan) return null;
  const mode = isMonthlyMode(setting.data?.mode) ? setting.data.mode : "off";
  if (plan.total <= 0 && mode === "off") return null;
  return { mode, total: plan.total, work: plan.lines.map((line) => line.description).join(", "), madeThisMonth: Boolean(made.data) };
}

// Made and waiting for someone to press Send, for Needs You.
export async function listMonthlyToSend(): Promise<{ clientId: string; name: string; amount: number }[]> {
  const { data, error } = await supabaseServer
    .from("monthly_invoices_made")
    .select("invoice_id")
    .not("invoice_id", "is", null)
    .order("month", { ascending: false })
    .limit(200);
  if (error || !data?.length) return [];
  const { data: drafts, error: draftsError } = await supabaseServer
    .from("invoices")
    .select("jobber_client_id, customer_name, total")
    .in(
      "id",
      data.map((row) => row.invoice_id as string),
    )
    .eq("status", "draft");
  if (draftsError) throw draftsError;
  return (drafts ?? []).map((row) => ({
    clientId: row.jobber_client_id as string,
    name: (row.customer_name as string | null) ?? "Unnamed customer",
    amount: toNumber(row.total as number),
  }));
}
