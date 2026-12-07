// Invoice automatically when a visit is completed (Ryan, 2026-12-07).
// Turned on in Settings > Autopay (migration 137). Runs right after a
// visit is marked complete (my-day/actions.ts's completeVisitCore, which
// also covers a completion saved on a phone with no signal), and does
// exactly what pressing "Create & Send" on the Ready to Invoice card
// would: autopay customers are charged and get a receipt, everyone else
// gets the invoice.
//
// Only for customers billed natively. Anything that needs a person is
// left on Ready to Invoice as before and noted for the daily email: no
// price on the job, no email or phone on file, or the double-billing
// guard (a paid Jobber invoice the same month).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { recordAuditLog, type AuditActor } from "@/lib/auditLog";
import { createInvoice } from "@/app/(platform)/invoices/actions";
import { serviceLabelFromTitle, suggestedLineItemsForVisit } from "@/lib/visitInvoiceLines";

export async function autoInvoiceEnabled(): Promise<boolean> {
  const { data, error } = await supabaseServer
    .from("auto_invoice_settings")
    .select("enabled")
    .eq("id", 1)
    .maybeSingle();

  return !error && data?.enabled === true;
}

export type AutoInvoiceOutcome =
  | { status: "off" | "not_native" | "already_invoiced" }
  | { status: "invoiced"; invoiceNumber: string | null; total: number; autopayCharged: boolean }
  | { status: "skipped"; reason: string };

async function log(actor: AuditActor, visitId: string, label: string, after: Record<string, unknown>): Promise<void> {
  await recordAuditLog({
    actor,
    action: "create",
    entityType: "auto_invoice",
    entityId: visitId,
    entityLabel: label,
    after,
  });
}

export async function autoInvoiceVisit(visitId: string, actor: AuditActor): Promise<AutoInvoiceOutcome> {
  if (!(await autoInvoiceEnabled())) return { status: "off" };

  const { data: visit } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_job_id, jobber_client_id, customer_name, title, price_override, jobber_invoice_id, invoice_dismissed_at")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (!visit || !visit.jobber_client_id) return { status: "skipped", reason: "Visit has no customer." };
  if (visit.jobber_invoice_id || visit.invoice_dismissed_at) return { status: "already_invoiced" };

  const { data: customer } = await supabaseServer
    .from("customers")
    .select("native_invoicing_enabled")
    .eq("jobber_client_id", visit.jobber_client_id)
    .maybeSingle();

  if (customer?.native_invoicing_enabled !== true) return { status: "not_native" };

  const name = (visit.customer_name as string | null) ?? "Customer";
  const lineItems = await suggestedLineItemsForVisit({
    jobber_visit_id: visit.jobber_visit_id as string,
    jobber_job_id: (visit.jobber_job_id as string | null) ?? null,
    title: (visit.title as string | null) ?? null,
    price_override: (visit.price_override as number | string | null) ?? null,
  });
  const total = lineItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

  if (lineItems.length === 0 || total <= 0) {
    const reason = "The job has no price to invoice.";
    await log(actor, visitId, `Not invoiced automatically: ${name}. ${reason}`, { outcome: "skipped", reason });
    return { status: "skipped", reason };
  }

  const { data: cost } = await supabaseServer
    .from("visit_material_cost")
    .select("material_cost")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();
  const directCost = Number(cost?.material_cost ?? 0);

  const result = await createInvoice({
    visitId,
    clientId: visit.jobber_client_id as string,
    customerName: (visit.customer_name as string | null) ?? null,
    lineItems,
    cost: directCost > 0 ? directCost : null,
    subject: `${name} - ${serviceLabelFromTitle((visit.title as string | null) ?? null)}`,
    dueNetDays: 0,
    markSent: true,
  });

  if (result.error || result.jobberOverlap) {
    const reason = result.jobberOverlap ? result.jobberOverlap.message : (result.error as string);
    await log(actor, visitId, `Not invoiced automatically: ${name}. ${reason}`, { outcome: "skipped", reason });
    return { status: "skipped", reason };
  }

  await log(
    actor,
    visitId,
    `Invoiced automatically: ${name}, invoice ${result.invoiceNumber ?? ""} $${total.toFixed(2)}${
      result.autopayCharged ? " (autopay charged)" : ""
    }`,
    { outcome: "invoiced", invoice_number: result.invoiceNumber, total, autopay_charged: Boolean(result.autopayCharged) }
  );

  return { status: "invoiced", invoiceNumber: result.invoiceNumber, total, autopayCharged: Boolean(result.autopayCharged) };
}
