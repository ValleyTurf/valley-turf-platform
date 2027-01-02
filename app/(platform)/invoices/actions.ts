"use server";

// Typed-args / {error, ...}-return Server Action, not a plain
// <form action> — same reasoning as my-day/actions.ts's
// startVisitTimer/stopVisitTimer: InvoiceCard.tsx is a client component
// that needs inline error/success feedback without a full page
// navigation, called via useTransition.
//
// Every customer is invoiced from this app; Jobber and QuickBooks are
// disconnected (2026-12-24). Each invoice is a native one (lib/invoices.ts, the same tables Stage 3-6 already built and proved
// out via /invoice-test), mirrored into jobber_invoices/jobber_payments
// (lib/payments.ts) so Revenue/Transactions/Job Costing Analytics/
// Dashboard/Reactivation keep working unchanged, with an autopay charge
// attempt + PDF/email/SMS delivery on send, matching /invoice-test's
// proven flow exactly.
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { userWhoCan } from "@/lib/access";
import { recordAuditLog } from "@/lib/auditLog";
import {
  getInvoiceById } from "@/lib/invoices";
import {
  recordManualInvoicePayment } from "@/lib/payments";
import {
  getPaymentMethodByClientId } from "@/lib/autopay";
import { chargeInvoiceAndSendReceipt } from "@/lib/autopayCharge";
import { getBaseUrl } from "@/lib/baseUrl";
import { sendInvoiceCopy } from "@/lib/invoiceDelivery";
import { createNativeInvoiceForVisit, type CreateInvoiceParams, type CreateInvoiceResult } from "@/lib/visitInvoice";

export async function createInvoice(
  params: CreateInvoiceParams
): Promise<CreateInvoiceResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in.", invoiceNumber: null, jobberWebUri: null };
  }

  const {
    visitId,
    clientId,
    customerName,
    lineItems,
    cost,
    subject,
    dueNetDays,
    markSent,
    allowJobberOverlap,
  } = params;

  if (!visitId || !clientId) {
    return { error: "Missing visit or customer.", invoiceNumber: null, jobberWebUri: null };
  }

  const trimmedLineItems = lineItems
    .map((item) => ({
      ...item,
      description: item.description.trim(),
      details: item.details?.trim() || null,
    }))
    .filter((item) => item.description);

  if (trimmedLineItems.length === 0) {
    return { error: "Enter at least one line item.", invoiceNumber: null, jobberWebUri: null };
  }

  for (const item of trimmedLineItems) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return { error: "Enter a valid quantity for every line item.", invoiceNumber: null, jobberWebUri: null };
    }

    if (!Number.isFinite(item.unitPrice) || item.unitPrice <= 0) {
      return { error: "Enter a valid price for every line item.", invoiceNumber: null, jobberWebUri: null };
    }
  }

  const trimmedSubject = subject.trim();

  return createNativeInvoiceForVisit(
    {
      visitId,
      clientId,
      customerName,
      lineItems: trimmedLineItems,
      cost,
      subject: trimmedSubject,
      dueNetDays,
      markSent,
      allowJobberOverlap,
    },
    actor
  );
}

export type ResendInvoiceResult = {
  error: string | null;
  delivered?: boolean;
};

// Re-sends an already-created NATIVE invoice's email/text -- Ryan's
// request, surfaced as a "Resend" button on the Customer page (see
// customers/[id]/actions.ts's resendCustomerInvoice wrapper). Native
// only: a real Jobber invoice is sent through Jobber's own system, which
// already has its own resend built in from within Jobber itself, so
// there's nothing for this app to re-trigger there.
//
// Deliberately does NOT touch status/sent_at or attempt another autopay
// charge -- this is "send the same invoice again," not "process it
// again." A paid or voided invoice has nothing left to resend.
export async function resendInvoice(invoiceId: string): Promise<ResendInvoiceResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const invoice = await getInvoiceById(invoiceId);

  if (!invoice) {
    return { error: "Invoice not found." };
  }

  if (invoice.status === "paid") {
    return { error: "This invoice has already been paid -- nothing to resend." };
  }

  if (invoice.status === "void") {
    return { error: "This invoice has been voided -- nothing to resend." };
  }

  // The actual PDF/email/SMS send lives in lib/invoiceDelivery.ts so the
  // daily overdue cron can resend through this exact same code.
  const sendResult = await sendInvoiceCopy(invoice, await getBaseUrl(), { sentByHand: true });

  if (!sendResult.ok) {
    return { error: sendResult.error };
  }

  // Ryan (2026-09-20): a native invoice saved as a draft and delivered
  // for the first time via this Resend button (see
  // markInvoicePaidManually's own comment below for the Debbie Edwards
  // case that pattern started from) never flipped out of "draft" --
  // this function only ever sent the email/SMS and logged the resend,
  // with nothing updating status. A still-"draft" invoice is explicitly
  // excluded from "unpaid" everywhere that reads jobber_invoices.status
  // directly (lib/dailyDigest.ts's isUnpaidInvoiceStatus, deliberately,
  // since a draft nobody's seen yet shouldn't nag anyone) -- so an
  // invoice actually delivered this way stayed invisible to the daily
  // digest's unpaid-invoices section forever, looking paid when it
  // was just never marked sent. Only touches status/sent_at/updated_at,
  // not the rest of the mirror row (subject, total, etc. are already
  // correct from the original mirror write at creation).
  if (invoice.status === "draft") {
    const sentAt = new Date().toISOString();

    await supabaseServer
      .from("invoices")
      .update({ status: "sent", sent_at: sentAt })
      .eq("id", invoice.id);

    await supabaseServer
      .from("jobber_invoices")
      .update({ status: "sent", updated_at: sentAt })
      .eq("jobber_invoice_id", `native-${invoice.id}`);
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "invoice",
    entityId: invoice.id,
    entityLabel: `${invoice.customerName ?? "Customer"} — Invoice ${invoice.invoiceNumber}`,
    after: { resent: true },
  });

  return { error: null, delivered: true };
}

export type MarkInvoicePaidManuallyResult = { error: string | null };

// Ryan (2026-09-20): Debbie Edwards paid in cash on a native invoice he'd
// saved as a draft -- no Stripe event is ever coming for that, so there
// was no way to reflect it as paid. This is that escape hatch: flips the
// invoice straight to paid (lib/payments.ts's recordManualInvoicePayment,
// same jobber_payments/QuickBooks bookkeeping a real Stripe payment gets)
// and sends absolutely nothing -- no email, no SMS, no receipt. That's
// the whole point: unlike resendInvoice above, this never touches
// sendInvoiceEmail/sendInvoiceSms/sendAutopayReceiptEmail/Sms at all.
export async function markInvoicePaidManually(
  invoiceId: string,
  method: string
): Promise<MarkInvoicePaidManuallyResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const invoice = await getInvoiceById(invoiceId);

  if (!invoice) {
    return { error: "Invoice not found." };
  }

  if (invoice.status === "paid") {
    return { error: "This invoice is already marked paid." };
  }

  if (invoice.status === "void") {
    return { error: "This invoice has been voided -- nothing to mark paid." };
  }

  const trimmedMethod = method.trim() || "Cash";

  const result = await recordManualInvoicePayment({
    invoiceId,
    paidAt: new Date().toISOString(),
    amount: invoice.total,
    method: trimmedMethod,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "invoice",
    entityId: invoice.id,
    entityLabel: `${invoice.customerName ?? "Customer"} — Invoice ${invoice.invoiceNumber}`,
    after: { status: "paid", manuallyMarkedPaid: true, method: trimmedMethod },
  });

  revalidatePath("/invoices");
  revalidatePath("/invoices/create");

  return { error: null };
}

export type ChargeInvoiceManuallyResult = { error: string | null };

// Ryan (2026-11-11): Heather Henderson enrolled in autopay the same day
// she had an older invoice already outstanding -- autopay only ever
// fires at the moment a NEW native invoice is created and sent
// (attemptAutopayCharge's only caller is createNativeInvoiceForVisit
// above), so her enrolling today did nothing for that already-existing
// invoice and there was no way to charge her saved card against it
// short of waiting for her next visit's invoice. This is that gap
// closed: a staff-triggered off-session charge against an
// already-enrolled customer's saved card, for THIS invoice, right now.
// Reuses attemptAutopayCharge as-is (same Stripe call, same metadata
// {source: "autopay"} so stripeWebhookProcessor.ts's
// payment_intent.succeeded handler treats it identically to an
// automatic autopay charge -- it's still the webhook, not this
// function, that ever flips the invoice to "paid"/writes the
// jobber_payments row, same single-writer reasoning as everywhere else
// autopay charges). The only things this function adds on top of
// attemptAutopayCharge: validating there's actually a saved,
// autopay-enabled card to charge (clearer error than a generic Stripe
// failure), sending the same autopay receipt email/SMS the automatic
// path sends, and an audit log entry so a charge triggered by a person
// is traceable as such.
export async function chargeInvoiceManually(
  invoiceId: string
): Promise<ChargeInvoiceManuallyResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const invoice = await getInvoiceById(invoiceId);

  if (!invoice) {
    return { error: "Invoice not found." };
  }

  if (invoice.status === "paid") {
    return { error: "This invoice has already been paid -- nothing to charge." };
  }

  if (invoice.status === "void") {
    return { error: "This invoice has been voided -- nothing to charge." };
  }

  if (!invoice.jobberClientId) {
    return { error: "This invoice has no linked customer to charge." };
  }

  const paymentMethod = await getPaymentMethodByClientId(invoice.jobberClientId);

  if (
    !paymentMethod ||
    !paymentMethod.autopayEnabled ||
    !paymentMethod.stripeCustomerId ||
    !paymentMethod.stripePaymentMethodId
  ) {
    return {
      error:
        "This customer doesn't have autopay enabled with a saved card -- nothing to charge.",
    };
  }

  // Charge + autopay receipt, shared with the scheduled cron and the
  // enrollment hook (lib/autopayCharge.ts).
  const chargeResult = await chargeInvoiceAndSendReceipt(invoice, "manual");

  if (!chargeResult.charged) {
    return { error: chargeResult.reason };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "invoice",
    entityId: invoice.id,
    entityLabel: `${invoice.customerName ?? "Customer"} — Invoice ${invoice.invoiceNumber}`,
    after: {
      manualAutopayCharge: true,
      cardLast4: paymentMethod.cardLast4,
    },
  });

  revalidatePath("/invoices");
  revalidatePath("/invoices/create");

  return { error: null };
}

export type DismissVisitInvoiceResult = { error: string | null };

// Manual escape hatch for visits Jobber itself already invoiced but
// won't ever link back to via Invoice.visits (see migration 078's
// header comment -- Jobber's own monthly-billing invoices link to the
// WRONG visit for some customers, e.g. Darcy Wearing/Patricia Bach/
// Dawn Kamal, confirmed via a since-removed diagnostic route). This
// never touches jobber_invoice_id -- doing so would make the visit look
// like it has a real linked invoice, which would be wrong for anything
// that reads that column expecting an actual jobber_invoices row (the
// Customer page, invoice ratings, etc.). invoice_dismissed_at is a
// deliberately separate signal: "excluded from this list", not
// "invoiced here."
export async function dismissVisitInvoice(
  visitId: string
): Promise<DismissVisitInvoiceResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (!visitId) {
    return { error: "Missing visit." };
  }

  const { data: visitRow, error: fetchError } = await supabaseServer
    .from("jobber_visits")
    .select("customer_name, title")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (fetchError) {
    return { error: `Could not look up visit: ${fetchError.message}` };
  }

  const { error } = await supabaseServer
    .from("jobber_visits")
    .update({
      invoice_dismissed_at: new Date().toISOString(),
      invoice_dismissed_by: actor.id,
      invoice_dismissed_by_name: actor.name,
      updated_at: new Date().toISOString(),
    })
    .eq("jobber_visit_id", visitId);

  if (error) {
    return { error: `Could not dismiss this visit: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit_invoice_dismissal",
    entityId: visitId,
    entityLabel: `${visitRow?.customer_name ?? "Customer"} — ${visitRow?.title ?? "Visit"}`,
    note: "Marked as already invoiced",
  });

  revalidatePath("/invoices/create");
  revalidatePath("/my-day");

  return { error: null };
}

// Reverses dismissVisitInvoice -- the visit goes back to showing up on
// the main Create Invoices list, same as if it had never been touched.
export async function undoDismissVisitInvoice(
  visitId: string
): Promise<DismissVisitInvoiceResult> {
  const actor = await userWhoCan("invoices_charge");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  if (!visitId) {
    return { error: "Missing visit." };
  }

  const { data: visitRow, error: fetchError } = await supabaseServer
    .from("jobber_visits")
    .select("customer_name, title")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (fetchError) {
    return { error: `Could not look up visit: ${fetchError.message}` };
  }

  const { error } = await supabaseServer
    .from("jobber_visits")
    .update({
      invoice_dismissed_at: null,
      invoice_dismissed_by: null,
      invoice_dismissed_by_name: null,
      updated_at: new Date().toISOString(),
    })
    .eq("jobber_visit_id", visitId);

  if (error) {
    return { error: `Could not undo this dismissal: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "visit_invoice_dismissal",
    entityId: visitId,
    entityLabel: `${visitRow?.customer_name ?? "Customer"} — ${visitRow?.title ?? "Visit"}`,
    note: "Undid \"already invoiced\"",
  });

  revalidatePath("/invoices/create");
  revalidatePath("/my-day");

  return { error: null };
}
