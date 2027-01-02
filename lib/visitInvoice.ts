// The invoice for one finished visit: made, charged or sent. Shared by Create
// Invoices (app/(platform)/invoices/actions.ts, which checks who is asking) and
// automatic invoicing (lib/autoInvoice.ts), which runs when a crew member
// finishes a visit, whatever that person can see.
import "server-only";
import { methodPhrase } from "@/lib/paymentMethodLabel";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { recordAuditLog, type AuditActor } from "@/lib/auditLog";
import {
  createInvoice as createNativeInvoice } from "@/lib/invoices";
import {
  mirrorNativeInvoiceInJobberTables } from "@/lib/payments";
import { generateInvoicePdf } from "@/lib/invoicePdf";
import {
  sendInvoiceEmail,
  sendInvoiceSms,
  sendAutopayReceiptEmail,
  sendAutopayReceiptSms } from "@/lib/notifications";
import {
  attemptAutopayCharge,
  getPaymentMethodByClientId,
  getOrCreateEnrollmentToken,
  planAutopayForInvoice } from "@/lib/autopay";
import { formatChargeDate } from "@/lib/autopayTiming";
import { phoenixToday, toPhoenixDateString } from "@/lib/phoenixDate";
import { getBaseUrl } from "@/lib/baseUrl";
import { tipUrlFor } from "@/lib/tipLogic";
import { checkJobberOverlap } from "@/lib/doubleBilling";
import { describeOverlap } from "@/lib/doubleBillingLogic";
import { getNotificationRecipients } from "@/lib/customerContacts";

export type InvoiceLineItemParam = {
  description: string;
  quantity: number;
  unitPrice: number;
  // Free-text sub-list (one included service per line), shown as
  // bullets under the description on the native-invoice PDF -- e.g. a
  // "Quarterly Cleaning 1000-1250" line item's Turf Fluff Up / Debris
  // Removal / ... breakdown. Not sent to Jobber's own invoiceCreate
  // mutation (that line-item type has no description field per
  // lib/jobberInvoice.ts's schema notes), so this only shows up on
  // native invoices, which use this app's own PDF renderer.
  details?: string | null;
};

export type CreateInvoiceParams = {
  visitId: string;
  clientId: string;
  customerName: string | null;
  lineItems: InvoiceLineItemParam[];
  cost: number | null;
  subject: string;
  dueNetDays: number;
  markSent: boolean;
  // Set after staff have seen the double-billing warning (a paid Jobber
  // invoice the same month, lib/doubleBilling.ts) and chose to go ahead.
  allowJobberOverlap?: boolean;
};

function lineItemsTotal(lineItems: InvoiceLineItemParam[]): number {
  return lineItems.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );
}

// Default line-item summary used anywhere a single short label is
// needed (audit log entity labels, the Jobber-mirror `subject` fallback)
// -- joins descriptions rather than picking just the first, so a
// multi-service invoice still reads clearly in those single-line spots.
function summarizeLineItems(lineItems: InvoiceLineItemParam[]): string {
  return lineItems.map((item) => item.description).join(", ");
}

export type CreateInvoiceResult = {
  error: string | null;
  invoiceNumber: string | null;
  jobberWebUri: string | null;
  // Native-only extras -- InvoiceCard.tsx treats these as optional so
  // the Jobber-path result shape (above) doesn't need to change at all.
  autopayCharged?: boolean;
  delivered?: boolean;
  // Nothing was created: this customer already paid Jobber this month, and
  // staff need to confirm (allowJobberOverlap) before billing them here.
  jobberOverlap?: { message: string };
};

export async function createNativeInvoiceForVisit(
  params: CreateInvoiceParams,
  actor: NonNullable<AuditActor>
): Promise<CreateInvoiceResult> {
  const { visitId, clientId, customerName, lineItems, cost, subject, dueNetDays, markSent } =
    params;
  const title = summarizeLineItems(lineItems);
  const price = lineItemsTotal(lineItems);

  const { data: customerRow, error: customerError } = await supabaseServer
    .from("customers")
    .select("email, phone, address_line_1, address_line_2, city, state, postal_code")
    .eq("jobber_client_id", clientId)
    .maybeSingle();

  if (customerError) {
    return {
      error: `Could not look up customer contact info: ${customerError.message}`,
      invoiceNumber: null,
      jobberWebUri: null,
    };
  }

  const customerEmail = (customerRow?.email as string | null) ?? null;
  const customerPhone = (customerRow?.phone as string | null) ?? null;

  // Snapshotted onto the invoice (migration 059) so it keeps showing
  // whatever address it was actually billed to, even if the customer's
  // address or current_property_id override (migration 052) changes
  // later. Note this reflects whichever property is currently "current"
  // for the customer -- there's no per-visit property link anywhere in
  // this app (Jobber doesn't expose one, and neither do jobber_visits),
  // so for a customer with more than one property, staff need to make
  // sure the right one is selected on the Customer page before creating
  // this invoice.
  const streetLine = [customerRow?.address_line_1, customerRow?.address_line_2]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(", ");
  const cityStateZip = [customerRow?.city, customerRow?.state]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(", ");
  const cityStateZipLine = [cityStateZip, customerRow?.postal_code]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ");
  const serviceAddress =
    [streetLine, cityStateZipLine].filter(Boolean).join("\n") || null;

  if (markSent && !params.allowJobberOverlap) {
    const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
    const overlap = await checkJobberOverlap(clientId, today);

    if (overlap) {
      return {
        error: null,
        invoiceNumber: null,
        jobberWebUri: null,
        jobberOverlap: { message: describeOverlap(customerName, overlap) },
      };
    }
  }

  if (markSent && !customerEmail && !customerPhone) {
    return {
      error:
        "This customer has no email or phone on file, so a native invoice can't be delivered. Add contact info on their Customer page first, or save as a draft.",
      invoiceNumber: null,
      jobberWebUri: null,
    };
  }

  const dueDate = new Date(`${phoenixToday()}T12:00:00Z`);
  dueDate.setUTCDate(dueDate.getUTCDate() + dueNetDays);
  const dueDateIso = dueDate.toISOString().slice(0, 10);

  const invoiceResult = await createNativeInvoice({
    jobberClientId: clientId,
    customerName,
    // Cost (the visit's whole direct-cost figure) is attached to the
    // first line item only -- same "cost is per-visit, not per-service"
    // simplification the Jobber-invoicing path uses.
    lineItems: lineItems.map((item, index) => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      cost: index === 0 ? cost ?? undefined : undefined,
      jobberVisitId: visitId,
      details: item.details ?? undefined,
    })),
    dueDate: dueDateIso,
    message: subject || null,
    serviceAddress,
    createdByUserId: actor.id,
    createdByName: actor.name,
  });

  if (!invoiceResult.ok) {
    return { error: invoiceResult.error, invoiceNumber: null, jobberWebUri: null };
  }

  const invoice = invoiceResult.value;

  // Same visit-linkage mechanism the Jobber path uses -- /invoices'
  // "ready to invoice" query is just `.is("jobber_invoice_id", null)`,
  // so writing this synthetic id here is all that's needed for the
  // visit to correctly drop off that list. No query changes required.
  await supabaseServer
    .from("jobber_visits")
    .update({
      jobber_invoice_id: `native-${invoice.id}`,
      updated_at: new Date().toISOString(),
    })
    .eq("jobber_visit_id", visitId);

  // Mirror into jobber_invoices immediately (draft or about-to-be-sent
  // status) so Revenue/Transactions/Job Costing Analytics see it right
  // away, same as the Jobber path's own optimistic local write below.
  await mirrorNativeInvoiceInJobberTables({
    invoiceId: invoice.id,
    jobberClientId: clientId,
    customerName,
    invoiceNumber: invoice.invoiceNumber,
    subject: subject || title,
    status: "draft",
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    total: invoice.total,
  });

  let autopayCharged = false;
  // Set only for a customer on a held autopay schedule -- replaces the
  // "set up autopay" line in the invoice email/text.
  let scheduledChargeNote: string | null = null;
  // undefined (not false) until a delivery attempt actually happens --
  // a saved draft (markSent=false) was never supposed to be delivered,
  // so it shouldn't render as a delivery failure in the UI.
  let delivered: boolean | undefined = undefined;

  if (markSent) {
    delivered = false;
    // Same order as /invoice-test/actions.ts's proven flow: try autopay
    // first, only fall through to email/SMS delivery if it didn't
    // charge (not enrolled, no card, decline, requires 3DS, etc.).
    //
    // Migration 105: a customer set to be charged N days after each
    // invoice isn't charged here -- the invoice goes out as usual with
    // a line saying when their card will be charged, and the daily cron
    // (lib/autopaySchedule.ts) makes the charge on that day. Everyone
    // else is charged now, including a pay-ahead customer: anything a
    // person invoices to them is an extra on top of their month-ahead
    // payment (lib/autopayPrepay.ts) and is charged right away.
    const todayPhoenix =
      toPhoenixDateString(new Date().toISOString()) ?? invoice.issueDate;
    const autopayPlan = await planAutopayForInvoice(invoice, todayPhoenix);

    if (autopayPlan.action === "charge_now") {
      const autopayResult = await attemptAutopayCharge(invoice, "invoice_created");
      autopayCharged = autopayResult.charged;

      if (!autopayResult.charged) {
        console.log(
          `Autopay not applied for invoice ${invoice.invoiceNumber}: ${autopayResult.reason}`
        );
      }
    } else if (autopayPlan.action === "hold") {
      scheduledChargeNote = `Your ${methodPhrase(
        autopayPlan.methodType,
        autopayPlan.cardLast4
      )} will be charged automatically on ${formatChargeDate(
        autopayPlan.chargeDate
      )}. No action needed.`;
    }

    try {
      const baseUrl = await getBaseUrl();
      const payUrl = invoice.publicToken ? `${baseUrl}/pay/${invoice.publicToken}` : null;
      const logoUrl = `${baseUrl}/branding/logo.png`;
      // Same public_token as the Pay Now link -- see lib/invoiceRatings.ts
      // and lib/notifications.ts's InvoiceEmail.rateUrl for why the
      // Google review URL itself is no longer read here (it's looked up
      // at click time in /rate/[token] instead, only for a genuine
      // 5-star).
      const rateUrl = invoice.publicToken ? `${baseUrl}/rate/${invoice.publicToken}` : null;

      // Fans out to any additional customer_contacts rows (migration 060)
      // explicitly flagged receives_notifications, alongside the primary
      // email/phone -- always includes the primary even if it's null (the
      // helper just drops empties), so this is a straight swap-in for the
      // old customerEmail/customerPhone singulars below.
      const recipients = await getNotificationRecipients(
        clientId,
        customerEmail,
        customerPhone
      );

      const pdfBuffer =
        recipients.emails.length > 0 && payUrl
          ? await generateInvoicePdf(
              invoice,
              lineItems.map((item) => ({
                description: item.description,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                lineTotal: item.quantity * item.unitPrice,
                details: item.details,
              }))
            )
          : null;

      if (autopayCharged) {
        const paymentMethod = await getPaymentMethodByClientId(clientId);

        if (pdfBuffer) {
          for (const toEmail of recipients.emails) {
            delivered =
              (await sendAutopayReceiptEmail({
                toEmail,
                customerName,
                invoiceNumber: invoice.invoiceNumber,
                total: invoice.total,
                cardLast4: paymentMethod?.cardLast4 ?? null,
                methodType: paymentMethod?.methodType ?? null,
                pdfBuffer,
                jobberClientId: clientId,
                tipUrl: tipUrlFor(baseUrl, invoice.publicToken),
                rateUrl,
              })) || delivered;
          }
        }

        for (const toPhone of recipients.phones) {
          delivered =
            (await sendAutopayReceiptSms(
              toPhone,
              customerName,
              invoice.invoiceNumber,
              invoice.total,
              paymentMethod?.cardLast4 ?? null,
              clientId,
              paymentMethod?.methodType ?? null,
              tipUrlFor(baseUrl, invoice.publicToken)
            )) || delivered;
        }
      } else if (payUrl) {
        // Ryan (2026-09-18): offer autopay enrollment right on the
        // invoice itself, not just via a separately-shared link -- only
        // reached here because autopay DIDN'T just charge this invoice
        // (not enrolled, no card, declined, needs 3DS, etc.), so there's
        // always something useful for the customer to do with it.
        // Best-effort: a failure here shouldn't block invoice delivery.
        const enrollment = await getOrCreateEnrollmentToken(clientId);
        const autopayUrl = enrollment.ok
          ? `${baseUrl}/autopay/${enrollment.token}`
          : null;

        if (pdfBuffer) {
          for (const toEmail of recipients.emails) {
            delivered =
              (await sendInvoiceEmail({
                toEmail,
                sentByHand: true,
                issueDate: invoice.issueDate,
                customerName,
                invoiceNumber: invoice.invoiceNumber,
                total: invoice.total,
                payNowUrl: payUrl,
                pdfBuffer,
                jobberClientId: clientId,
                logoUrl,
                rateUrl,
                autopayUrl,
                scheduledChargeNote,
              })) || delivered;
          }
        }

        for (const toPhone of recipients.phones) {
          delivered =
            (await sendInvoiceSms(
              toPhone,
              customerName,
              invoice.invoiceNumber,
              invoice.total,
              payUrl,
              clientId,
              autopayUrl,
              scheduledChargeNote
            )) || delivered;
        }
      }
    } catch (deliveryError) {
      console.error(
        `PDF/email/SMS generation threw for native invoice ${invoice.invoiceNumber}:`,
        deliveryError
      );
      // Not a hard failure -- the invoice and its mirror already exist,
      // same "degrade to a banner, don't crash the action" reasoning as
      // /invoice-test/actions.ts.
    }

    // Once autopay has charged, the invoice is handled regardless of
    // receipt delivery -- same reasoning as /invoice-test. Otherwise
    // flip both the native invoice and its mirror to "sent" once
    // delivery was attempted, whether or not it actually succeeded on
    // every channel (matches the Jobber path, which marks sent
    // regardless of whether Jobber's own email actually lands).
    if (!autopayCharged) {
      await supabaseServer
        .from("invoices")
        .update({ status: "sent", sent_at: new Date().toISOString() })
        .eq("id", invoice.id);

      await mirrorNativeInvoiceInJobberTables({
        invoiceId: invoice.id,
        jobberClientId: clientId,
        customerName,
        invoiceNumber: invoice.invoiceNumber,
        subject: subject || title,
        status: "sent",
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        total: invoice.total,
      });
    }
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "invoice",
    entityId: invoice.id,
    entityLabel: `${customerName ?? "Customer"} — ${title}`,
    after: {
      price,
      cost,
      due_net_days: dueNetDays,
      mark_sent: markSent,
      invoice_number: invoice.invoiceNumber,
      native: true,
      autopay_charged: autopayCharged,
      delivered,
    },
  });

  // Invoices hub (2026-09 reorg): /invoices is now the report (former
  // /invoices/history), and /invoices/create is the completed-visits
  // list this action's own visit just came off of -- both need to
  // reflect a freshly created invoice. /my-day too, now that this same
  // InvoiceCard flow can also be triggered from a crew member's own
  // visit card there (native-invoicing customers only -- see my-day's
  // own comment on this).
  revalidatePath("/invoices");
  revalidatePath("/invoices/create");
  revalidatePath("/job-costs");
  revalidatePath("/job-costing-analytics");
  revalidatePath("/revenue");
  revalidatePath("/my-day");

  return {
    error: null,
    invoiceNumber: invoice.invoiceNumber,
    jobberWebUri: null,
    autopayCharged,
    delivered,
  };
}

