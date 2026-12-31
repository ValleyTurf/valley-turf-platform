// New-lead alerts, sent by email (Resend) and text (Twilio).
//
// Both channels are optional and independently gated by env vars — until
// those are configured in Vercel, this quietly does nothing. That lets
// email go live as soon as RESEND_API_KEY is set, without waiting on
// Twilio's carrier registration (A2P 10DLC) to clear.
//
// See the comment at the top of lib/supabase-server.ts — same guard,
// same reason. This file reads RESEND_API_KEY/TWILIO_* directly.
//
// Every customer-facing send below (not the internal staff alerts at
// the bottom of this file) takes a jobberClientId and logs itself to
// contact_history (lib/contactHistory.ts) after a successful send --
// that's what powers the Customer page's Contact History section. The
// logging call is fire-and-forget from each send function's
// perspective: logContactHistory() never throws, so a logging hiccup
// can't turn a successful text/email into a reported failure.
//
// Those same customer-facing sends also all check
// customers.notifications_opted_out first (isOptedOutOfNotifications
// below, migration 084) -- Ryan, 2026-09-24: some accounts (starting
// with Lehi Cove and Hampton Villas) don't want any automated messages.
// sendManualEmail/sendManualSms are deliberately NOT gated -- those are
// a staff member's own one-off decision to reach out, not an automated
// notification -- and neither are the internal staff alerts at the
// bottom of this file, which were never customer-facing to begin with.
import type { DriveCopy } from "@/lib/driveBackup";
import { isBankMethod } from "@/lib/paymentMethodLabel";
import "server-only";
import { getUnreadMessageCount, logContactHistory } from "@/lib/contactHistory";
import { sendPush } from "@/lib/webPush";
import { sendTwilioMessage, twilioSidOf } from "@/lib/twilioSend";
import { replyToAddressFor } from "@/lib/replyRouting";
import { supabaseServer } from "@/lib/supabase-server";
import { getBusiness } from "@/lib/business";

// Overridable via env vars so who gets alerted doesn't require a code
// change + redeploy. Falls back to the original hardcoded values if unset.
const ALERT_EMAIL = process.env.ALERT_EMAIL || "valleyturfrevival@gmail.com";
const ALERT_PHONE = process.env.ALERT_PHONE || "+14803314596";

// Every customer-facing send uses this as its From header -- Resend (and
// email generally) accepts "Display Name <address>" for the from field,
// but every send in this file was just passing the bare address, so
// Gmail/Outlook had nothing to show but the address's local part (e.g.
// "invoices") as the sender name. Centralized here so every send shows
// "Valley Turf Revival" regardless of which mailbox it's actually sent
// from (invoices@, no-reply@, etc.).
function fromHeader(name: string): string {
  const address = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
  return `${name} <${address}>`;
}

// customers.customer_name is a full name ("Sarah Mendez") -- this pulls
// just the first word for a shorter, more personal greeting ("Hi
// Sarah,"). Only used by sendInvoiceSms today (Ryan's request); every
// other greeting in this file still uses the full name.
// On invoices and receipts, the emails people go looking for later.
const PORTAL_LINK = `<p style="margin: 0 0 14px;">See your visits, photos and receipts any time in your <a href="https://go.valleyturfrevival.com/portal" style="color: #174734; font-weight: bold;">customer portal</a>.</p>`;

function firstNameOf(name: string | null): string {
  const trimmed = name?.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0];
}

// See the file-header comment: every customer-facing send below checks
// this first. A null jobberClientId (e.g. a lead with no linked
// customer record yet) always sends -- there's no customer row that
// could have opted out. A lookup error also fails open (sends) rather
// than silently swallowing real notifications over a transient DB
// hiccup; it's logged so a persistent failure is still visible.
export async function isOptedOutOfNotifications(
  jobberClientId: string | null
): Promise<boolean> {
  if (!jobberClientId) return false;

  const { data, error } = await supabaseServer
    .from("customers")
    .select("notifications_opted_out")
    .eq("jobber_client_id", jobberClientId)
    .maybeSingle();

  if (error) {
    console.error(
      `Failed to check notifications_opted_out for ${jobberClientId}:`,
      error.message
    );
    return false;
  }

  return data?.notifications_opted_out === true;
}

export type NewLeadAlert = {
  name: string | null;
  phone: string | null;
  email: string | null;
  source: string | null;
  campaignName: string | null;
  // Lets the push open the lead straight away.
  leadId?: string | null;
};

export async function sendNewLeadAlerts(lead: NewLeadAlert): Promise<void> {
  await Promise.allSettled([
    sendLeadEmailAlert(lead),
    sendLeadSmsAlert(lead),
    sendLeadPush(lead),
  ]);
}

async function sendLeadPush(lead: NewLeadAlert): Promise<void> {
  try {
    await sendPush("new_lead", {
      title: `New lead: ${lead.name || "Unknown"}`,
      body:
        [lead.phone, lead.campaignName || lead.source]
          .filter(Boolean)
          .join(" - ") || "Tap to open",
      url: lead.leadId ? `/leads/${lead.leadId}` : "/leads",
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    });
  } catch (error) {
    console.error("Lead push error:", error);
  }
}

function escapeHtml(value: string | null): string {
  if (!value) return "—";

  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Same escaping as escapeHtml above, minus its "—" fallback for empty
// input -- used for staff-typed free text (sendManualEmail's body) where
// an empty paragraph should just render as nothing, not a literal dash.
function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function sendLeadEmailAlert(lead: NewLeadAlert): Promise<void> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return;
  }

  const subject = `New lead: ${lead.name || "Unknown"}${
    lead.campaignName ? ` (${lead.campaignName})` : ""
  }`;

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">New lead captured</p>
      <p><strong>Name:</strong> ${escapeHtml(lead.name)}</p>
      <p><strong>Phone:</strong> ${escapeHtml(lead.phone)}</p>
      <p><strong>Email:</strong> ${escapeHtml(lead.email)}</p>
      <p><strong>Source:</strong> ${escapeHtml(lead.source)}</p>
      <p><strong>Campaign:</strong> ${escapeHtml(lead.campaignName)}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: ALERT_EMAIL,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Lead email alert failed:",
        response.status,
        await response.text()
      );
    }
  } catch (error) {
    console.error("Lead email alert error:", error);
  }
}

// Ryan's request: a staff-facing heads-up the moment money actually
// comes in, separate from the customer-facing receipt (sendManualPayment
// ReceiptEmail/Sms, or the autopay receipt sent synchronously by the
// invoice-send flow). Fires for every successful payment_intent.succeeded
// (lib/stripeWebhookProcessor.ts) regardless of whether it was a manual
// Pay Now checkout or an autopay charge -- an internal alert like
// sendNewLeadAlerts above, so no logContactHistory call.
export type PaymentReceivedAlert = {
  invoiceNumber: string;
  customerName: string | null;
  amount: number;
  method: string | null;
  viaAutopay: boolean;
  // Derived tip portion of `amount` (lib/payments.ts's markInvoicePaid) --
  // optional/omitted when there's no tip, so this alert just adds one
  // more line for Ryan rather than requiring every caller to know about it.
  tipAmount?: number;
};

export async function sendPaymentReceivedAlertEmail(
  alert: PaymentReceivedAlert
): Promise<void> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return;
  }

  const amountLabel = alert.amount.toFixed(2);
  const methodLabel = alert.viaAutopay
    ? "Autopay (saved card)"
    : alert.method === "us_bank_account"
      ? "Bank transfer (ACH)"
      : alert.method === "card"
        ? "Card"
        : "Card or bank transfer";

  const subject = `Payment received: $${amountLabel} -- Invoice ${alert.invoiceNumber}`;

  const tipRow =
    alert.tipAmount && alert.tipAmount > 0
      ? `<p><strong>Includes tip:</strong> $${alert.tipAmount.toFixed(2)}</p>`
      : "";

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Payment received</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.customerName)}</p>
      <p><strong>Invoice:</strong> ${escapeHtml(alert.invoiceNumber)}</p>
      <p><strong>Amount:</strong> $${amountLabel}</p>
      ${tipRow}
      <p><strong>Method:</strong> ${escapeHtml(methodLabel)}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: ALERT_EMAIL,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Payment received alert email failed:",
        response.status,
        await response.text()
      );
    }
  } catch (error) {
    console.error("Payment received alert email error:", error);
  }
}

// Ops digest, once a day (lib/dailyDigest.ts) -- an internal alert like
// sendNewLeadAlerts above, not a customer-facing send, so no
// logContactHistory call and no reply-routing address. Draft wording
// pending Ryan's review, same as the other new templates this week.
export type DailyDigestSection = {
  count: number;
  sample: string[];
};

// Unpaid invoices additionally carries a running $ total across every
// matching invoice, not just the sampled ones -- shown in the section
// title so the dollar figure is visible even when there are more unpaid
// invoices than the sample cap shows.
export type UnpaidInvoicesSection = DailyDigestSection & {
  totalAmount: number;
};

export type DailyDigestData = {
  unloggedJobCosts: DailyDigestSection;
  visitsMissingPhotos: DailyDigestSection;
  // Invoice ratings of 4 or below from the last 24h (ROADMAP.md Fresh
  // Ideas #10) -- a backstop alongside sendLowRatingAlert's immediate
  // text/email, in case that immediate alert failed to deliver or got
  // missed, and a single place to review a rough morning at a glance.
  lowRatings: DailyDigestSection;
  quotesApprovedNotScheduled: DailyDigestSection;
  openShifts: DailyDigestSection;
  openTimers: DailyDigestSection;
  unpaidInvoices: UnpaidInvoicesSection;
  remindersGoingOutToday: DailyDigestSection;
  // Recurring jobs with a missing occurrence or no upcoming visits at
  // all (lib/recurringGaps.ts) -- cleared from Recurring Services.
  scheduleGaps: DailyDigestSection;
  // Pages or actions that threw in the last 24h (lib/pageErrors.ts).
  pageErrors: DailyDigestSection;
  // Autopay charges that failed in the last 24h, invoice still unpaid
  // (lib/autopaySchedule.ts).
  failedAutopayCharges: DailyDigestSection;
  failedTexts: DailyDigestSection;
  waitingReplies: DailyDigestSection;
  // New leads still without a quote after more than a day (Leads page).
  waitingLeads: DailyDigestSection;
  // Website quote forms started but not sent (Leads page).
  unfinishedQuotes: DailyDigestSection;
  // Pay-ahead customers being charged tomorrow, with amounts, and
  // already-invoiced visits that were skipped/cancelled in the last 7
  // days (lib/autopayPrepay.ts).
  monthAheadChargesTomorrow: DailyDigestSection;
  skippedInvoicedVisits: DailyDigestSection;
  // Truck service items overdue or coming due (Truck page).
  truckService: DailyDigestSection;
  // Automatic invoicing in the last 24h (lib/autoInvoice.ts): what went
  // out, and what was left on Ready to Invoice and why.
  autoInvoiced: DailyDigestSection;
  autoInvoiceSkipped: DailyDigestSection;
  // Quotes created but never sent (lib/draftQuotes.ts).
  unsentQuotes: DailyDigestSection;
  // Tasks whose day has come (lib/tasks.ts).
  dueTasks: DailyDigestSection;
};

function digestSectionHtml(title: string, section: DailyDigestSection, emptyLabel: string): string {
  if (section.count === 0) {
    return `
      <div style="margin-bottom: 20px;">
        <p style="font-size: 15px; font-weight: bold; margin-bottom: 4px;">${escapeHtml(title)}</p>
        <p style="color: #6b705c; font-size: 13px; margin: 0;">${escapeHtml(emptyLabel)}</p>
      </div>
    `;
  }

  const items = section.sample
    .map((line) => `<li style="margin-bottom: 2px;">${escapeHtmlText(line)}</li>`)
    .join("");
  const overflow = section.count > section.sample.length
    ? `<li style="color: #6b705c;">+ ${section.count - section.sample.length} more</li>`
    : "";

  return `
    <div style="margin-bottom: 20px;">
      <p style="font-size: 15px; font-weight: bold; margin-bottom: 4px;">${escapeHtml(title)} (${section.count})</p>
      <ul style="margin: 0; padding-left: 20px; font-size: 13px;">
        ${items}${overflow}
      </ul>
    </div>
  `;
}

export async function sendDailyDigestEmail(
  toEmail: string,
  data: DailyDigestData
): Promise<boolean> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send daily digest email: RESEND_API_KEY is not set.");
    return false;
  }

  const dateLabel = new Date().toLocaleDateString("en-US", {
    timeZone: "America/Phoenix",
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 18px; font-weight: bold;">Daily Ops Digest -- ${escapeHtml(dateLabel)}</p>
      ${digestSectionHtml(
        "Unlogged job costs",
        data.unloggedJobCosts,
        "Nothing outstanding."
      )}
      ${digestSectionHtml(
        "Visits missing photos (last 7 days)",
        data.visitsMissingPhotos,
        "All good."
      )}
      ${digestSectionHtml(
        "Tasks due (Task List)",
        data.dueTasks,
        "None due."
      )}
      ${digestSectionHtml(
        "Low invoice ratings (last 24h, 4 stars or below)",
        data.lowRatings,
        "No low ratings."
      )}
      ${digestSectionHtml(
        "Cards being charged tomorrow for the month ahead",
        data.monthAheadChargesTomorrow,
        "None tomorrow."
      )}
      ${digestSectionHtml(
        "Skipped or cancelled visits that were already invoiced (last 7 days) -- refund or credit is your call",
        data.skippedInvoicedVisits,
        "None."
      )}
      ${digestSectionHtml(
        "Truck maintenance overdue or coming due (Truck page)",
        data.truckService,
        "Nothing due."
      )}
      ${digestSectionHtml(
        "Quotes still in draft -- never sent (Quotes page)",
        data.unsentQuotes,
        "Every quote has been sent."
      )}
      ${digestSectionHtml(
        "Invoiced automatically when visits were completed (last 24h)",
        data.autoInvoiced,
        "None."
      )}
      ${digestSectionHtml(
        "Completed visits NOT invoiced automatically (last 24h) -- invoice them from Ready to Invoice",
        data.autoInvoiceSkipped,
        "None."
      )}
      ${digestSectionHtml(
        "Autopay charges that failed (last 24h)",
        data.failedAutopayCharges,
        "No failed charges."
      )}
      ${digestSectionHtml(
        "Customers waiting on a reply for over a day (Messages > Needs reply)",
        data.waitingReplies,
        "Everyone has been answered."
      )}
      ${digestSectionHtml(
        "New leads still waiting on a quote for over a day (Leads page)",
        data.waitingLeads,
        "Every lead has a quote or is being handled."
      )}
      ${digestSectionHtml(
        "Didn't finish the website quote form (Leads page) -- call or email, they didn't agree to texts",
        data.unfinishedQuotes,
        "None."
      )}
      ${digestSectionHtml(
        "Texts that were not delivered (last 24h) -- an email copy goes out automatically where we have an address",
        data.failedTexts,
        "Every text was delivered."
      )}
      ${digestSectionHtml(
        "Pages that crashed (last 24h)",
        data.pageErrors,
        "No crashes."
      )}
      ${digestSectionHtml(
        "Recurring schedules with a gap (review on Recurring Services)",
        data.scheduleGaps,
        "No gaps found."
      )}
      ${digestSectionHtml(
        "Quotes approved but not yet scheduled",
        data.quotesApprovedNotScheduled,
        "None."
      )}
      ${digestSectionHtml(
        "Still clocked in (timeclock)",
        data.openShifts,
        "No open shifts."
      )}
      ${digestSectionHtml(
        "Job timers left running",
        data.openTimers,
        "No stuck timers."
      )}
      ${digestSectionHtml(
        `Unpaid invoices -- $${data.unpaidInvoices.totalAmount.toFixed(2)} outstanding`,
        data.unpaidInvoices,
        "Nothing unpaid."
      )}
      ${digestSectionHtml(
        "Visit reminders going out today at 8am",
        data.remindersGoingOutToday,
        "None queued today."
      )}
      <p style="color: #6b705c; font-size: 12px; margin-top: 20px;">This is an automated summary -- no action needed unless something above looks off.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: toEmail,
        subject: `Daily Ops Digest -- ${dateLabel}`,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Daily digest email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("Daily digest email error:", error);
    return false;
  }
}

export type PortalMagicLinkEmail = {
  toEmail: string;
  customerName: string | null;
  loginUrl: string;
  jobberClientId: string | null;
};

// Unlike sendNewLeadAlerts (an internal alert to staff), this goes out to
// a customer, so silently no-op'ing when RESEND_API_KEY isn't set would
// be a real problem — a customer who can never get their sign-in link is
// worse than the login page just not existing. The route handler that
// calls this surfaces the returned boolean back to the user as an error
// message instead of pretending it worked.
export async function sendPortalMagicLinkEmail(
  request: PortalMagicLinkEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error(
      "Cannot send portal magic link email: RESEND_API_KEY is not set."
    );
    return false;
  }

  const greetingName = request.customerName || "there";

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Use the link below to sign in to your ${biz.name} customer portal. This link is valid for 15 minutes and can only be used once.</p>
      <p style="margin: 24px 0;">
        <a
          href="${request.loginUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;"
        >
          Sign in to your account
        </a>
      </p>
      <p style="color: #6b705c; font-size: 12px;">If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Sign in to your ${biz.name} portal`,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Portal magic link email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: "Portal Sign-In Link",
      summary: "Sent a magic sign-in link for the customer portal.",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Portal magic link email error:", error);
    return false;
  }
}

// Text counterpart to sendPortalMagicLinkEmail -- for the phone-based
// portal sign-in option (a customer might not have an email on file, or
// just prefers a text). Same single-use/15-minute link, just delivered
// over SMS instead. Returns a boolean for the same reason the email
// version does -- app/portal/login/actions.ts needs to know whether the
// text actually went out.
export async function sendPortalMagicLinkSms(
  toPhone: string,
  customerName: string | null,
  loginUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send portal magic link text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const body = `Hi ${greetingName}, this is ${biz.name}. Use this link to sign in to your customer portal (valid 15 min, one-time use): ${loginUrl}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Portal magic link SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "Portal Sign-In Link",
      summary: "Sent a magic sign-in link for the customer portal.",
    });

    return true;
  } catch (error) {
    console.error("Portal magic link SMS error:", error);
    return false;
  }
}

export type ManualEmail = {
  toEmail: string;
  customerName: string | null;
  subject: string;
  body: string;
  jobberClientId: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  // What it was about, so it can be found again.
  relatedType?: string;
  relatedId?: string;
  // Campaigns only: the signed token for this person's unsubscribe link.
  unsubscribeToken?: string;
};

// Staff-composed, one-off email -- unlike every other function in this
// file (a fixed, pre-written message triggered by some event), this
// sends whatever subject/body a staff member types into the "Compose
// Email" form (see lib/composeEmailAction.ts and
// app/components/ComposeEmailForm.tsx, rendered on the Customer page,
// the Reactivation Pipeline, and Customer Intelligence). Plain
// paragraphs, no button/CTA chrome -- staff are writing this themselves,
// so it should read like a normal email, not an automated notice.
export async function sendManualEmail(request: ManualEmail): Promise<boolean> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send manual email: RESEND_API_KEY is not set.");
    return false;
  }

  const unsubscribe = request.unsubscribeToken ? `https://go.valleyturfrevival.com/unsubscribe/${request.unsubscribeToken}` : null;
  const footer = unsubscribe
    ? `<p style="margin-top: 28px; border-top: 1px solid #e7e2d5; padding-top: 12px; font-size: 12px; color: #6b705c;">
        ${escapeHtmlText([biz.name, biz.mailingAddress].filter(Boolean).join(", "))}<br>
        <a href="${unsubscribe}" style="color: #6b705c;">Unsubscribe</a> from offers and news.
      </p>`
    : "";

  // Each blank-line-separated chunk of the staff-typed body becomes its
  // own paragraph; single newlines within a chunk become <br> -- close
  // enough to how the plain text reads without asking staff to write any
  // HTML themselves.
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      ${request.body
        .split(/\n{2,}/)
        .map(
          (paragraph) =>
            `<p>${escapeHtmlText(paragraph).replace(/\n/g, "<br>")}</p>`
        )
        .join("")}
      ${footer}
    </div>
  `;

  const replyTo = replyToAddressFor(request.jobberClientId, biz.name);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyTo,
        subject: request.subject,
        html,
        ...(unsubscribe
          ? {
              headers: {
                "List-Unsubscribe": `<${unsubscribe.replace("/unsubscribe/", "/api/unsubscribe/")}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
      }),
    });

    if (!response.ok) {
      // Logs the computed reply_to value alongside the failure -- when
      // this fires as a 422 "Invalid 'reply_to' field", the value here
      // is the fastest way to see exactly what Resend rejected and why
      // (a stray character in RESEND_REPLY_DOMAIN, an unexpected
      // jobberClientId shape, etc.) without guessing.
      console.error(
        "Manual email failed:",
        response.status,
        await response.text(),
        "reply_to attempted:",
        replyTo
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: request.subject,
      summary: request.body,
      resendEmailId: data.id ?? null,
      createdByUserId: request.createdByUserId ?? null,
      createdByName: request.createdByName ?? null,
      relatedType: request.relatedType,
      relatedId: request.relatedId,
    });

    return true;
  } catch (error) {
    console.error("Manual email error:", error);
    return false;
  }
}

export type ManualSms = {
  toPhone: string;
  body: string;
  jobberClientId: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  relatedType?: string;
  relatedId?: string;
};

// Staff-composed, one-off text -- the SMS counterpart to sendManualEmail
// above (see lib/composeSmsAction.ts and ComposeSmsForm/ReplyForm for the
// entry points). Sent as-is, no template wrapper -- staff are writing
// this themselves, same "reads like a normal text" reasoning as the
// manual email version.
export async function sendManualSms(request: ManualSms): Promise<boolean> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send manual text: Twilio env vars are not set.");
    return false;
  }

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: request.toPhone, from: fromNumber, body: request.body });

    if (!response.ok) {
      console.error("Manual text failed:", response.status, await response.text());
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId: request.jobberClientId,
      channel: "sms",
      summary: request.body,
      createdByUserId: request.createdByUserId ?? null,
      createdByName: request.createdByName ?? null,
      relatedType: request.relatedType,
      relatedId: request.relatedId,
    });

    return true;
  } catch (error) {
    console.error("Manual text error:", error);
    return false;
  }
}

// Customer-facing "we're on our way" text, sent from a My Day card
// (app/(platform)/my-day/actions.ts's sendOnMyWay). Unlike
// sendLeadSmsAlert below (an internal alert to staff that silently no-ops
// without Twilio configured), this goes to a customer and the crew member
// who tapped the button needs to know whether it actually went out —
// same reasoning as sendPortalMagicLinkEmail returning a boolean instead
// of swallowing the failure.
export async function sendOnMyWaySms(
  toPhone: string,
  customerName: string | null,
  jobberClientId: string | null,
  // Crew-entered ETA (see OnWayButton.tsx) -- always a positive integer
  // by the time it gets here, validated in my-day/actions.ts's
  // sendOnWay() before this is ever called.
  etaMinutes: number
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send 'on my way' text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const body = `Hi ${greetingName}, this is ${biz.name} — we're on our way to your property now for your turf cleaning! We will be there in about ${etaMinutes} minutes.`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "'On my way' SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "On My Way",
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("'On my way' SMS error:", error);
    return false;
  }
}

// Customer-facing invoice text -- for customers with no email on file
// (phone-only), or as a second channel alongside email. Sends the
// stable /pay/[token] link (lib/invoices.ts's publicToken), never a raw
// Stripe Checkout Session URL -- those expire in ~24h, and a text is
// exactly the kind of thing someone might not open same-day. Same
// boolean-return, non-silent pattern as sendOnMyWaySms above -- the
// caller needs to know whether this actually went out.
export async function sendInvoiceSms(
  toPhone: string,
  customerName: string | null,
  invoiceNumber: string,
  payUrl: string,
  jobberClientId: string | null,
  // Same reasoning as InvoiceEmail's autopayUrl above -- an optional
  // second link to the public /autopay/[token] enrollment page, appended
  // to the text when this client has one to offer. Optional (not just
  // nullable) so every other caller of this function keeps compiling
  // unchanged.
  autopayUrl?: string | null,
  // Same as InvoiceEmail's scheduledChargeNote -- replaces the autopay
  // pitch when the customer is already enrolled on a held schedule.
  scheduledChargeNote?: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send invoice text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const autopaySuffix = scheduledChargeNote
    ? ` ${scheduledChargeNote}`
    : autopayUrl
      ? ` Want us to pay it automatically next time? Set up Autopay with a card or bank account: ${autopayUrl}`
      : "";
  const body = `Hi ${greetingName}, this is ${biz.name}. Your invoice ${invoiceNumber} is ready: ${payUrl} Thank you for your business!${autopaySuffix}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Invoice SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: `Invoice ${invoiceNumber} Sent`,
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("Invoice SMS error:", error);
    return false;
  }
}

// Overdue-invoice payment reminder (lib/invoiceReminders.ts's cron-driven
// send loop, at whichever day-offsets are enabled in
// invoice_reminder_rules -- Ryan's default: 3 and 10 days past due).
// Draft wording -- same spirit as the visit-reminder text Ryan reviewed
// and rewrote; flag if this needs adjusting.
export type OverdueInvoiceEmail = {
  toEmail: string;
  customerName: string | null;
  invoiceNumber: string;
  total: number;
  dueDateLabel: string;
  payUrl: string;
  jobberClientId: string | null;
};

export async function sendOverdueInvoiceEmail(
  request: OverdueInvoiceEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send overdue invoice email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(request.customerName);

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>This is a friendly reminder that invoice <strong>${escapeHtml(
        request.invoiceNumber
      )}</strong> from ${biz.name}, for <strong>$${request.total.toFixed(
    2
  )}</strong>, is past due and still awaiting payment.</p>
      <p style="margin: 20px 0;">
        <a
          href="${request.payUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;"
        >
          Pay Now
        </a>
      </p>
      <p style="color: #6b705c; font-size: 12px;">Already paid this? Just reply and let us know. Questions about the invoice? Reply here too.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Invoice ${request.invoiceNumber} is past due -- ${biz.name}`,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Overdue invoice email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: `Invoice ${request.invoiceNumber} Overdue Reminder`,
      summary: `Past-due reminder for $${request.total.toFixed(2)}, due ${request.dueDateLabel}.`,
      relatedType: "invoice",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Overdue invoice email error:", error);
    return false;
  }
}

// Text counterpart to sendOverdueInvoiceEmail -- same reasoning as
// sendInvoiceSms alongside sendInvoiceEmail.
export async function sendOverdueInvoiceSms(
  toPhone: string,
  customerName: string | null,
  invoiceNumber: string,
  total: number,
  dueDateLabel: string,
  payUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send overdue invoice text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const body = `Hi ${greetingName}, this is ${biz.name}. Invoice ${invoiceNumber} ($${total.toFixed(
    2
  )}) is past due and still awaiting payment. Pay here: ${payUrl}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Overdue invoice SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: `Invoice ${invoiceNumber} Overdue Reminder`,
      summary: `Past-due reminder for $${total.toFixed(2)}, due ${dueDateLabel}.`,
      relatedType: "invoice",
    });

    return true;
  } catch (error) {
    console.error("Overdue invoice SMS error:", error);
    return false;
  }
}

// Quote follow-up nudge (lib/quoteFollowups.ts's cron-driven send loop,
// at whichever day-offsets are enabled in quote_followup_rules -- Ryan's
// requested defaults: 2 and 5 days after a quote is marked sent). Draft
// wording, same as the overdue-invoice reminder above -- flag if this
// needs adjusting.
export type QuoteFollowupEmail = {
  toEmail: string;
  recipientName: string | null;
  quoteUrl: string;
  jobberClientId: string | null;
};

export async function sendQuoteFollowupEmail(
  request: QuoteFollowupEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send quote follow-up email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(request.recipientName);

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Just checking in on the quote we sent from ${biz.name} -- it's still available whenever you're ready.</p>
      <p style="margin: 20px 0;">
        <a
          href="${request.quoteUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;"
        >
          View Your Quote
        </a>
      </p>
      <p style="color: #6b705c; font-size: 12px;">Questions, or want to talk through it? Just reply to this email.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Still interested? Your quote from ${biz.name}`,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Quote follow-up email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: "Quote Follow-Up",
      summary: "Sent a follow-up nudge for an unaccepted quote.",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Quote follow-up email error:", error);
    return false;
  }
}

// Text counterpart to sendQuoteFollowupEmail.
export async function sendQuoteFollowupSms(
  toPhone: string,
  recipientName: string | null,
  quoteUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send quote follow-up text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(recipientName);
  const body = `Hi ${greetingName}, this is ${biz.name}. Just checking in on the quote we sent -- still available whenever you're ready: ${quoteUrl}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Quote follow-up SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "Quote Follow-Up",
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("Quote follow-up SMS error:", error);
    return false;
  }
}

// Initial quote send (Ryan's wording, Sept 2026) -- distinct from
// sendQuoteFollowupEmail/Sms above, which are the cron-driven nudge for
// an already-sent, not-yet-responded-to quote. This is the real "Send"
// action on the quote page (app/(platform)/quotes/actions.ts's
// sendQuote), replacing the old copy-the-link-yourself-only flow.
export type QuoteSendEmail = {
  toEmail: string;
  recipientName: string | null;
  quoteUrl: string;
  jobberClientId: string | null;
};

export async function sendQuoteEmail(request: QuoteSendEmail): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send quote email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(request.recipientName);

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Thank you for reaching out to ${biz.name} for a turf cleaning quote!</p>
      <p style="margin: 24px 0;">
        <a
          href="${request.quoteUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;"
        >
          Click here to see quote
        </a>
      </p>
      <p>We look forward to earning your business! You can click accept in the quote or reply to this message and we will work to get you scheduled.</p>
      <p>If you have any questions, reach out here or call/text ${biz.phoneDashed}.</p>
      <p>Thank You,<br>${biz.ownerFirstName}<br>${biz.name}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Your Quote from ${biz.name}`,
        html,
      }),
    });

    if (!response.ok) {
      console.error("Quote email failed:", response.status, await response.text());
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: "Quote Sent",
      summary: "Sent the initial quote link.",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Quote email error:", error);
    return false;
  }
}

// Condensed counterpart for SMS -- Ryan only gave the email wording; this
// is a shortened version of the same message, confirmed against the
// mockup he approved (2026-09-22).
export async function sendQuoteSms(
  toPhone: string,
  recipientName: string | null,
  quoteUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send quote text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(recipientName);
  const body = `Hi ${greetingName}, thanks for reaching out to ${biz.name} for a turf cleaning quote! View & accept here: ${quoteUrl} Questions? Call/text ${biz.phoneDashed}. -${biz.ownerFirstName}, ${biz.name}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error("Quote SMS failed:", response.status, await response.text());
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "Quote Sent",
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("Quote SMS error:", error);
    return false;
  }
}

// --- Staff alerts: viewed / accepted / declined ----------------------
// Same "internal alert" shape as sendPaymentReceivedAlertEmail/
// sendNewLeadAlerts above (ALERT_EMAIL/ALERT_PHONE, no logContactHistory
// since this isn't a customer-facing send). Called from
// app/q/[token]/actions.ts (viewed/accepted/declined all happen on the
// public, unauthenticated quote page).
export type QuoteStatusAlert = {
  quoteNumber: number;
  recipientName: string | null;
  quoteUrl: string;
};

async function sendStaffAlertEmail(subject: string, html: string): Promise<void> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: fromHeader(biz.name), to: ALERT_EMAIL, subject, html }),
    });

    if (!response.ok) {
      console.error("Staff alert email failed:", response.status, await response.text());
    }
  } catch (error) {
    console.error("Staff alert email error:", error);
  }
}

// Scheduled-job watchdog (lib/cronWatch.ts): one plain email to the alert
// address when a background job did not run, failed, or recovered.
export async function sendJobWatchEmail(subject: string, lines: string[]): Promise<void> {
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${lines
    .map((line) => `<p>${escape(line)}</p>`)
    .join("")}</div>`;
  await sendStaffAlertEmail(subject, html);
}

// A customer's bank is pulling a card payment back (lib/disputes.ts).
export async function sendDisputeAlertEmail(alert: {
  title: string;
  body: string;
  invoiceNumber: string | null;
  needsAnswer: boolean;
  url: string;
}): Promise<void> {
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">${escapeHtml(alert.title)}</p>
      <p>${escapeHtml(alert.body)}</p>
      ${alert.invoiceNumber ? `<p><strong>Invoice:</strong> ${escapeHtml(alert.invoiceNumber)}</p>` : ""}
      ${
        alert.needsAnswer
          ? "<p>Send Stripe your proof: the invoice, photos from the visit, the time log and any texts with the customer. If nobody answers by the deadline, the customer wins.</p>"
          : ""
      }
      <p><a href="${escapeHtml(alert.url)}">Open in Stripe</a></p>
    </div>
  `;
  await sendStaffAlertEmail(alert.title, html);
}

async function sendStaffAlertSms(body: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;
  if (!accountSid || !authToken || !fromNumber) return;

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${accountSid}:${authToken}`
          ).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: ALERT_PHONE, From: fromNumber, Body: body }),
      }
    );

    if (!response.ok) {
      console.error("Staff alert SMS failed:", response.status, await response.text());
    }
  } catch (error) {
    console.error("Staff alert SMS error:", error);
  }
}

export async function sendQuoteViewedAlert(alert: QuoteStatusAlert): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `Quote #${alert.quoteNumber} viewed -- ${name}`;
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Quote viewed</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.recipientName)}</p>
      <p><strong>Quote:</strong> #${alert.quoteNumber}</p>
      <p><a href="${alert.quoteUrl}">${alert.quoteUrl}</a></p>
    </div>
  `;
  const sms = `Quote #${alert.quoteNumber} viewed by ${name}.`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

export async function sendQuotePlanAlert(alert: QuoteStatusAlert & { plan: string }): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `${name} wants a plan: ${alert.plan}`;
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">New recurring plan</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.recipientName)}</p>
      <p><strong>Plan:</strong> ${escapeHtml(alert.plan)}</p>
      <p><strong>Quote:</strong> <a href="${alert.quoteUrl}">#${alert.quoteNumber}</a></p>
      <p>It's on the Task List to set up.</p>
    </div>
  `;
  const sms = `${name} picked a plan on quote #${alert.quoteNumber}: ${alert.plan}. It's on your Task List.`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

export async function sendQuoteAcceptedAlert(alert: QuoteStatusAlert): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `Quote #${alert.quoteNumber} ACCEPTED -- ${name}`;
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Quote accepted</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.recipientName)}</p>
      <p><strong>Quote:</strong> #${alert.quoteNumber}</p>
      <p>A job has been created and is ready to schedule.</p>
    </div>
  `;
  const sms = `Quote #${alert.quoteNumber} ACCEPTED by ${name}. Ready to schedule.`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

// "I'm still interested" on an expired quote. quoteUrl is the CRM page
// here, since that's where it gets renewed.
export async function sendQuoteInterestAlert(alert: QuoteStatusAlert): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `Still interested: ${name}, expired quote #${alert.quoteNumber}`;
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Still interested in an expired quote</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.recipientName)}</p>
      <p><strong>Quote:</strong> #${alert.quoteNumber}</p>
      <p><a href="${alert.quoteUrl}">Open it to renew</a></p>
    </div>
  `;
  const sms = `${name} is still interested in expired quote #${alert.quoteNumber}. Renew it: ${alert.quoteUrl}`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

export async function sendQuoteQuestionAlert(alert: QuoteStatusAlert & { question: string }): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `Question about quote #${alert.quoteNumber} from ${name}`;
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">${escapeHtml(subject)}</p>
      <p>${escapeHtml(alert.question)}</p>
      <p><a href="${alert.quoteUrl}">Reply in Messages</a></p>
    </div>
  `;
  const sms = `${subject}: ${alert.question.slice(0, 300)} Reply: ${alert.quoteUrl}`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

export type QuoteDeclinedAlert = QuoteStatusAlert & { responseNote: string | null };

export async function sendQuoteDeclinedAlert(alert: QuoteDeclinedAlert): Promise<void> {
  const name = alert.recipientName || "A customer";
  const subject = `Quote #${alert.quoteNumber} declined -- ${name}`;
  const noteHtml = alert.responseNote
    ? `<p><strong>Note:</strong> "${escapeHtmlText(alert.responseNote)}"</p>`
    : "";
  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Quote declined</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.recipientName)}</p>
      <p><strong>Quote:</strong> #${alert.quoteNumber}</p>
      ${noteHtml}
    </div>
  `;
  const sms = `Quote #${alert.quoteNumber} declined by ${name}.${
    alert.responseNote ? ` Note: "${alert.responseNote}"` : ""
  }`;
  await Promise.allSettled([sendStaffAlertEmail(subject, html), sendStaffAlertSms(sms)]);
}

export type InvoiceEmail = {
  toEmail: string;
  customerName: string | null;
  invoiceNumber: string;
  total: number;
  // The stable /pay/[publicToken] page (app/pay/[token]/), NOT a raw
  // Stripe Checkout Session URL -- those expire ~24h after creation.
  // The Checkout Session itself gets minted fresh when the customer
  // actually clicks Pay Now on that page.
  payNowUrl: string;
  pdfBuffer: Buffer;
  jobberClientId: string | null;
  // Ryan (2026-09-18): a secondary, low-key link alongside Pay Now so a
  // customer who hasn't enrolled yet can opt into autopay right from the
  // invoice itself, not just via a separately-shared link. Points at the
  // public, unauthenticated /autopay/[token] page (app/autopay/[token]/,
  // same page the staff-shared link and this function's caller both use)
  // -- that page already shows "Add Card & Enable Autopay" or "Update
  // Card" depending on whether this client already has one on file, so
  // the link itself never needs to know or branch on enrollment status.
  // null skips the block entirely (no linked customer to enroll).
  autopayUrl?: string | null;
  // Migration 105: set when this customer is enrolled in autopay on a
  // held schedule ("Your card ending in 1234 will be charged
  // automatically on Dec 1. No action needed."). Shown in place of the
  // Set-up-Autopay line -- they're already set up, and without this
  // they'd reasonably pay by hand and then be charged again by nobody's
  // fault.
  scheduledChargeNote?: string | null;
  // Absolute URL to public/branding/logo.png -- built by the caller from
  // getBaseUrl() (lib/baseUrl.ts) since this file has no request context
  // of its own to derive a host from. Gmail/Outlook/Apple Mail don't
  // render inline SVG in emails, which is why this points at the PNG
  // export rather than the site's logo.svg.
  logoUrl: string;
  // Base /rate/[publicToken] URL for this invoice (lib/invoiceRatings.ts,
  // ROADMAP.md Fresh Ideas #10) -- built by the caller from getBaseUrl()
  // + the invoice's public_token, same reasoning as logoUrl/payNowUrl
  // above. null skips the block entirely (an invoice with no public
  // token has nowhere for the stars to link). Each star link appends its
  // own ?score=N; the actual review_request_settings.google_review_url
  // lookup now happens at click time in the /rate route itself (only a
  // genuine 5-star routes on to it), not baked into the email at send
  // time -- so changing that URL later takes effect on every
  // previously-sent invoice email too.
  rateUrl: string | null;
};

// Customer-facing, like sendPortalMagicLinkEmail -- returns a boolean
// rather than silently no-op'ing, since the caller needs to know whether
// to mark the invoice "sent" or surface an error back to staff.
export async function sendInvoiceEmail(
  request: InvoiceEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send invoice email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = request.customerName || "there";

  // Ryan's Sept 2026 redesign: logo + "Valley Turf Revival Invoice"
  // header, amount due + Pay Now button up top (before the greeting),
  // then the note, then a satisfaction-rating ask at the very bottom --
  // on every invoice that needs to be paid (not gated on recurring
  // status; that turned out to be more complexity than it was worth).
  //
  // Sept 2026 update (ROADMAP.md Fresh Ideas #10): the stars are now
  // real links, one per row, each showing how many stars that row
  // represents (row 5 = all five filled) -- tapping a row hits the
  // public /rate/[token] page with that score, rather than jumping
  // straight to Google. Only a genuine 5-star continues on to the real
  // Google review link from there; 1-4 stays internal and alerts Ryan
  // instead. This is what makes a separate private-feedback funnel
  // (ROADMAP.md's former #9) unnecessary -- the star click itself is the
  // gate.
  const reviewBlock = request.rateUrl
    ? `
      <div style="background: #f7f6f1; border-radius: 12px; padding: 16px 18px; text-align: center; margin-top: 20px;">
        <p style="margin: 0 0 4px; font-weight: bold;">Did we do a great job?</p>
        <p style="margin: 0 0 14px;">Tap the row below that matches how your last visit went.</p>
        <div>
          ${[1, 2, 3, 4, 5]
            .map((n) => {
              const stars = "&#9733;".repeat(n) + "&#9734;".repeat(5 - n);
              return `
              <div style="margin-bottom: 3px;">
                <a
                  href="${request.rateUrl}?score=${n}"
                  style="text-decoration: none; color: #e8a721; font-size: 19px; letter-spacing: 3px;"
                >${stars}</a>
              </div>
            `;
            })
            .join("")}
        </div>
      </div>
    `
    : "";

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <div style="padding: 20px; text-align: center; border-bottom: 2px solid #174734;">
        <img src="${request.logoUrl}" alt="${biz.name}" style="height: 56px; width: auto; margin-bottom: 8px;" />
        <p style="font-size: 17px; font-weight: bold; margin: 0; letter-spacing: 0.02em;">${biz.name} Invoice</p>
      </div>
      <div style="padding: 24px 20px;">
        <div style="text-align: center; margin: 0 0 20px;">
          <p style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #6b705c; margin: 0 0 4px;">Amount due</p>
          <p style="font-size: 32px; font-weight: bold; margin: 0 0 16px;">$${request.total.toFixed(2)}</p>
          <a
            href="${request.payNowUrl}"
            style="background-color: #174734; color: #ffffff; padding: 12px 28px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;"
          >
            Pay Now
          </a>
          ${
            request.scheduledChargeNote
              ? `
          <p style="margin: 12px 0 0; font-size: 13px; font-weight: bold;">
            ${escapeHtmlText(request.scheduledChargeNote)}
          </p>
          `
              : request.autopayUrl
              ? `
          <p style="margin: 12px 0 0; font-size: 12px;">
            <a href="${request.autopayUrl}" style="color: #6b705c; text-decoration: underline;">
              Set up Autopay
            </a> so we can pay this automatically next time, from a card or bank account
          </p>
          `
              : ""
          }
        </div>
        <div style="border-top: 0.5px solid #e7e2d5; margin: 20px 0; padding-top: 20px;">
          <p style="font-size: 16px; margin: 0 0 14px;">Hi ${escapeHtml(greetingName)},</p>
          <p style="margin: 0 0 14px;">Thank you for your recent business with ${biz.name}. Your invoice <strong>${escapeHtml(
            request.invoiceNumber
          )}</strong> is attached, for <strong>$${request.total.toFixed(2)}</strong>.</p>
          <p style="margin: 0 0 14px;">Questions about this invoice? Just reply to this email.</p>
          ${PORTAL_LINK}
          <p style="margin: 0;">Thank you,<br>${biz.name}</p>
          ${reviewBlock}
        </div>
      </div>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Invoice ${request.invoiceNumber} from ${biz.name}`,
        html,
        attachments: [
          {
            filename: `${request.invoiceNumber}.pdf`,
            content: request.pdfBuffer.toString("base64"),
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error(
        "Invoice email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: `Invoice ${request.invoiceNumber} Sent`,
      summary: `Invoice for $${request.total.toFixed(2)}.`,
      relatedType: "invoice",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Invoice email error:", error);
    return false;
  }
}

export type AutopayReceiptEmail = {
  toEmail: string;
  customerName: string | null;
  invoiceNumber: string;
  total: number;
  cardLast4: string | null;
  // "us_bank_account" for a bank (ACH) debit, which is started but not yet
  // cleared; anything else is a card, charged and final.
  methodType?: string | null;
  pdfBuffer: Buffer;
  jobberClientId: string | null;
  // Optional "leave a tip for your crew" link (app/tip/[token]). Autopay
  // customers never see the Pay Now page, which is where tipping happens.
  tipUrl?: string | null;
};

// Sent instead of sendInvoiceEmail when lib/autopay.ts's
// attemptAutopayCharge() succeeds -- a receipt, not a request for
// payment, so no Pay Now button. Same PDF-attached pattern as the
// regular invoice email for consistent recordkeeping either way.
export async function sendAutopayReceiptEmail(
  request: AutopayReceiptEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send autopay receipt email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(request.customerName);
  const bank = isBankMethod(request.methodType);
  const tipBlock = request.tipUrl
    ? `<p style="margin-top: 18px;">Happy with your service? You can leave a tip for your crew:</p>
      <p><a href="${escapeHtml(request.tipUrl)}" style="display: inline-block; background: #174734; color: #ffffff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: bold;">Leave a tip</a></p>`
    : "";
  const cardSuffix = request.cardLast4 ? ` (card ending in ${request.cardLast4})` : "";
  const bankSuffix = request.cardLast4 ? ` ending in ${request.cardLast4}` : "";

  const html = bank
    ? `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>We have started your automatic payment of <strong>$${request.total.toFixed(
        2
      )}</strong> for invoice <strong>${escapeHtml(
        request.invoiceNumber
      )}</strong> from ${biz.name}, from your bank account${escapeHtml(
        bankSuffix
      )}.</p>
      <p>Bank payments usually take 3 to 5 business days to clear. No action is needed, and we will only be in touch if your bank returns the payment. Your invoice is attached for your records.</p>
      ${tipBlock}
      ${PORTAL_LINK}
      <p style="color: #6b705c; font-size: 12px;">Questions about this payment? Just reply to this email.</p>
    </div>
  `
    : `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Your invoice <strong>${escapeHtml(
        request.invoiceNumber
      )}</strong> from ${biz.name} has been paid automatically${escapeHtml(
        cardSuffix
      )} for <strong>$${request.total.toFixed(
        2
      )}</strong>, for your recent turf cleaning service.</p>
      <p>Your receipt is attached. No action is needed.</p>
      ${tipBlock}
      ${PORTAL_LINK}
      <p style="color: #6b705c; font-size: 12px;">Questions about this charge? Just reply to this email.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: bank
          ? `Invoice ${request.invoiceNumber}: automatic bank payment started -- ${biz.name}`
          : `Invoice ${request.invoiceNumber} paid automatically -- ${biz.name}`,
        html,
        attachments: [
          {
            filename: `${request.invoiceNumber}.pdf`,
            content: request.pdfBuffer.toString("base64"),
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error(
        "Autopay receipt email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: bank
        ? `Invoice ${request.invoiceNumber} Autopay Bank Payment Started`
        : `Invoice ${request.invoiceNumber} Autopay Receipt`,
      summary: bank
        ? `Automatic bank payment of $${request.total.toFixed(2)} started${
            request.cardLast4 ? ` (bank account ending in ${request.cardLast4})` : ""
          }; clears in 3 to 5 business days.`
        : `Paid automatically for $${request.total.toFixed(2)}${
            request.cardLast4 ? ` (card ending in ${request.cardLast4})` : ""
          }.`,
      relatedType: "invoice",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Autopay receipt email error:", error);
    return false;
  }
}

// Text counterpart to sendAutopayReceiptEmail -- same reasoning as
// sendInvoiceSms existing alongside sendInvoiceEmail for phone-only
// customers.
export async function sendAutopayReceiptSms(
  toPhone: string,
  customerName: string | null,
  invoiceNumber: string,
  total: number,
  cardLast4: string | null,
  jobberClientId: string | null,
  methodType?: string | null,
  tipUrl?: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send autopay receipt text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const cardSuffix = cardLast4 ? ` (card ending in ${cardLast4})` : "";
  // Same wording as the email receipt, minus "Your receipt is attached" --
  // Twilio SMS can't carry a PDF, so that line would be false here.
  const body = isBankMethod(methodType)
    ? `Hi ${greetingName}, we have started your automatic bank payment${
        cardLast4 ? ` (bank account ending in ${cardLast4})` : ""
      } of $${total.toFixed(2)} for invoice ${invoiceNumber} from ${biz.name}. Bank payments usually clear in 3 to 5 business days. No action is needed.`
    : `Hi ${greetingName}, Your invoice ${invoiceNumber} from ${biz.name} has been paid automatically${cardSuffix} for $${total.toFixed(
        2
      )}, for your recent turf cleaning service. No action is needed.`;
  const fullBody = tipUrl ? `${body} Want to thank your crew? Leave a tip: ${tipUrl}` : body;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: fullBody });

    if (!response.ok) {
      console.error(
        "Autopay receipt SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: isBankMethod(methodType)
        ? `Invoice ${invoiceNumber} Autopay Bank Payment Started`
        : `Invoice ${invoiceNumber} Autopay Receipt`,
      summary: body,
      relatedType: "invoice",
    });

    return true;
  } catch (error) {
    console.error("Autopay receipt SMS error:", error);
    return false;
  }
}

// Sent when a customer completes a manual "Pay Now" payment (Stripe
// Checkout, /pay/[token]) -- the counterpart to sendAutopayReceiptEmail
// above, which only covers autopay's off-session charge. Fired from
// lib/stripeWebhookProcessor.ts's payment_intent.succeeded handler
// (the same event autopay's off-session charge also produces -- that
// handler checks metadata.source === "autopay" first and skips this
// send when it's set, since attemptAutopayCharge() already sent the
// autopay receipt synchronously). Draft wording pending Ryan's review,
// same as the overdue-invoice/quote-followup templates.
export type ManualPaymentReceiptEmail = {
  toEmail: string;
  customerName: string | null;
  invoiceNumber: string;
  // The FULL amount actually captured by Stripe (invoice total plus any
  // tip added at checkout, app/pay/[token]/TipSelector.tsx) -- NOT
  // invoice.total. Previously this got invoice.total passed in, which
  // silently dropped the tip from the amount shown on the receipt (Ryan's
  // report: customer paid $216 with a tip, receipt showed $180).
  total: number;
  // Derived by lib/payments.ts's markInvoicePaid as (amount captured -
  // invoice.total) -- Stripe never tracks a tip as its own figure.
  // Zero/undefined just omits the tip line below.
  tipAmount?: number;
  pdfBuffer: Buffer;
  jobberClientId: string | null;
};

export async function sendManualPaymentReceiptEmail(
  request: ManualPaymentReceiptEmail
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(request.jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send manual payment receipt email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(request.customerName);
  const tipLine =
    request.tipAmount && request.tipAmount > 0
      ? `<p>This includes a <strong>$${request.tipAmount.toFixed(2)}</strong> tip -- thank you!</p>`
      : "";

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Thanks -- we've received your payment of <strong>$${request.total.toFixed(
        2
      )}</strong> for invoice <strong>${escapeHtml(
    request.invoiceNumber
  )}</strong> from ${biz.name}.</p>
      ${tipLine}
      <p>Your receipt is attached.</p>
      ${PORTAL_LINK}
      <p style="color: #6b705c; font-size: 12px;">Questions about this payment? Just reply to this email.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: request.toEmail,
        reply_to: replyToAddressFor(request.jobberClientId, biz.name),
        subject: `Invoice ${request.invoiceNumber} paid -- ${biz.name}`,
        html,
        attachments: [
          {
            filename: `${request.invoiceNumber}.pdf`,
            content: request.pdfBuffer.toString("base64"),
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error(
        "Manual payment receipt email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId: request.jobberClientId,
      channel: "email",
      subject: `Invoice ${request.invoiceNumber} Payment Receipt`,
      summary: `Payment received for $${request.total.toFixed(2)}.`,
      relatedType: "invoice",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Manual payment receipt email error:", error);
    return false;
  }
}

// Text counterpart to sendManualPaymentReceiptEmail -- same reasoning as
// sendInvoiceSms alongside sendInvoiceEmail. `total` is the FULL amount
// captured (invoice total + tip, same as the email version -- see that
// type's comment); `tipAmount` is optional and just adds a short mention
// when there was one.
export async function sendManualPaymentReceiptSms(
  toPhone: string,
  customerName: string | null,
  invoiceNumber: string,
  total: number,
  jobberClientId: string | null,
  tipAmount?: number
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send manual payment receipt text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const tipNote = tipAmount && tipAmount > 0 ? ` (includes a $${tipAmount.toFixed(2)} tip)` : "";
  const body = `Hi ${greetingName}, this is ${biz.name}. We've received your payment of $${total.toFixed(
    2
  )}${tipNote} for invoice ${invoiceNumber}. Thank you!`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Manual payment receipt SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: `Invoice ${invoiceNumber} Payment Receipt`,
      summary: body,
      relatedType: "invoice",
    });

    return true;
  } catch (error) {
    console.error("Manual payment receipt SMS error:", error);
    return false;
  }
}

// Pre-visit reminder text (Tier 3, Jobber Independence Roadmap) --
// fired by lib/visitReminders.ts's cron-driven send loop at whichever
// day-offsets are enabled in visit_reminder_rules (Ryan's default: 4
// days and 2 days before the visit). Same wording both times -- Ryan's
// explicit call, rather than the 4-day and 2-day rules reading
// differently. Same boolean-return pattern as sendOnMyWaySms -- the cron
// route logs failures per-visit rather than silently losing track of who
// didn't get reminded.
export async function sendVisitReminderSms(
  toPhone: string,
  customerName: string | null,
  visitDateLabel: string,
  confirmUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send visit reminder text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);
  const body = `Hi ${greetingName}, we have your next turf cleaning with ${biz.name} scheduled for ${visitDateLabel}. Please confirm here: ${confirmUrl} — or reply to this message if you need to reschedule. Before we arrive, please try to pick up any easily removable dog waste. Thank you!`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Visit reminder SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "Visit Reminder",
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("Visit reminder SMS error:", error);
    return false;
  }
}

// Email counterpart to sendVisitReminderSms -- same wording (Ryan wants
// text and email to match), sent independently (not either/or) so a
// customer with both on file gets both.
export async function sendVisitReminderEmail(
  toEmail: string,
  customerName: string | null,
  visitDateLabel: string,
  confirmUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send visit reminder email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = firstNameOf(customerName);

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>We have your next turf cleaning with ${biz.name} scheduled for <strong>${escapeHtml(
        visitDateLabel
      )}</strong>.</p>
      <p style="margin: 24px 0;">
        <a
          href="${confirmUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;"
        >
          Confirm My Visit
        </a>
      </p>
      <p>Need to reschedule? Just reply to this email or give us a call.</p>
      <p>Before we arrive, please try to pick up any easily removable dog waste. Thank you!</p>
      <p style="margin-top: 20px;">${biz.name}</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: toEmail,
        reply_to: replyToAddressFor(jobberClientId, biz.name),
        subject: "Upcoming Turf Cleaning Appointment",
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Visit reminder email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId,
      channel: "email",
      subject: "Visit Reminder",
      summary: `Reminder + confirm link for visit on ${visitDateLabel}.`,
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Visit reminder email error:", error);
    return false;
  }
}

// Review-request text (Tier 3) -- built and wired per Ryan's request, but
// review_request_settings.enabled defaults false (migration 055), so
// lib/reviewRequests.ts never actually calls this in production until
// Ryan turns it on from Settings. Kept here rather than inline in
// lib/reviewRequests.ts to match every other outbound message in this
// file living in one place.
export async function sendReviewRequestSms(
  toPhone: string,
  customerName: string | null,
  reviewUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error("Cannot send review request text: Twilio env vars are not set.");
    return false;
  }

  const greetingName = customerName?.trim() || "there";
  const body = `Hi ${greetingName}, thanks for choosing ${biz.name}! If you have a minute, we'd really appreciate a quick review: ${reviewUrl}`;

  try {
    const response = await sendTwilioMessage({ accountSid, authToken, to: toPhone, from: fromNumber, body: body });

    if (!response.ok) {
      console.error(
        "Review request SMS failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    await logContactHistory({
      twilioSid: await twilioSidOf(response),
      jobberClientId,
      channel: "sms",
      subject: "Review Request",
      summary: body,
    });

    return true;
  } catch (error) {
    console.error("Review request SMS error:", error);
    return false;
  }
}

// Email counterpart to sendReviewRequestSms -- same "built, not active"
// status (see header comment above).
export async function sendReviewRequestEmail(
  toEmail: string,
  customerName: string | null,
  reviewUrl: string,
  jobberClientId: string | null
): Promise<boolean> {
  const biz = await getBusiness();
  if (await isOptedOutOfNotifications(jobberClientId)) {
    return false;
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send review request email: RESEND_API_KEY is not set.");
    return false;
  }

  const greetingName = customerName || "there";

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px;">Hi ${escapeHtml(greetingName)},</p>
      <p>Thanks for choosing ${biz.name}! If you have a minute, we'd really appreciate a quick review.</p>
      <p style="margin: 24px 0;">
        <a
          href="${reviewUrl}"
          style="background-color: #174734; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold;"
        >
          Leave a Review
        </a>
      </p>
      <p style="color: #6b705c; font-size: 12px;">Thanks for your support -- it means a lot to a local business.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: toEmail,
        reply_to: replyToAddressFor(jobberClientId, biz.name),
        subject: "How did we do?",
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Review request email failed:",
        response.status,
        await response.text()
      );
      return false;
    }

    const data = (await response.json()) as { id?: string };

    await logContactHistory({
      jobberClientId,
      channel: "email",
      subject: "Review Request",
      summary: "Asked for a Google review.",
      resendEmailId: data.id ?? null,
    });

    return true;
  } catch (error) {
    console.error("Review request email error:", error);
    return false;
  }
}

async function sendLeadSmsAlert(lead: NewLeadAlert): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return;
  }

  const body = [
    `New lead: ${lead.name || "Unknown"}`,
    lead.phone,
    lead.campaignName,
  ]
    .filter(Boolean)
    .join(" · ");

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${accountSid}:${authToken}`
          ).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: ALERT_PHONE,
          From: fromNumber,
          Body: body,
        }),
      }
    );

    if (!response.ok) {
      console.error(
        "Lead SMS alert failed:",
        response.status,
        await response.text()
      );
    }
  } catch (error) {
    console.error("Lead SMS alert error:", error);
  }
}

export type LowRatingAlert = {
  invoiceNumber: string;
  customerName: string | null;
  score: number;
  jobberClientId: string | null;
};

// Internal alert to staff (Ryan's call, ROADMAP.md Fresh Ideas #10) --
// fires from lib/invoiceRatings.ts's submitInvoiceRating() the moment a
// customer submits a 1-4 star rating on their invoice, so same-day
// follow-up is possible. Same "silently no-op without Twilio/Resend
// configured" shape as sendNewLeadAlerts above -- an internal alert, not
// a customer-facing send. Also rolled into the daily digest
// (DailyDigestData.lowRatings) as a backstop in case this fails to
// deliver or gets missed.
export async function sendLowRatingAlert(alert: LowRatingAlert): Promise<void> {
  await Promise.allSettled([
    sendLowRatingEmailAlert(alert),
    sendLowRatingSmsAlert(alert),
  ]);
}

async function sendLowRatingEmailAlert(alert: LowRatingAlert): Promise<void> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return;
  }

  const stars = "&#9733;".repeat(alert.score) + "&#9734;".repeat(5 - alert.score);
  const subject = `Low rating (${alert.score}/5): ${alert.customerName || "Unknown customer"}`;

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 16px; font-weight: bold;">Invoice rated ${alert.score} of 5 stars</p>
      <p style="font-size: 20px; color: #e8a721; letter-spacing: 3px; margin: 8px 0;">${stars}</p>
      <p><strong>Customer:</strong> ${escapeHtml(alert.customerName)}</p>
      <p><strong>Invoice:</strong> ${escapeHtml(alert.invoiceNumber)}</p>
      <p style="color: #6b705c; font-size: 12px; margin-top: 16px;">This rating stayed internal -- it was not sent on to Google.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: ALERT_EMAIL,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        "Low rating email alert failed:",
        response.status,
        await response.text()
      );
    }
  } catch (error) {
    console.error("Low rating email alert error:", error);
  }
}

async function sendLowRatingSmsAlert(alert: LowRatingAlert): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return;
  }

  const body = [
    `Low rating: ${alert.score}/5 stars`,
    alert.customerName || "Unknown customer",
    `Invoice ${alert.invoiceNumber}`,
  ]
    .filter(Boolean)
    .join(" · ");

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${accountSid}:${authToken}`
          ).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: ALERT_PHONE,
          From: fromNumber,
          Body: body,
        }),
      }
    );

    if (!response.ok) {
      console.error(
        "Low rating SMS alert failed:",
        response.status,
        await response.text()
      );
    }
  } catch (error) {
    console.error("Low rating SMS alert error:", error);
  }
}

export type BackupEmailData =
  | {
      ok: true;
      fileName: string;
      bytes: number;
      tables: number;
      rows: number;
      failedTables: string[];
      downloadUrl: string | null;
      drive: DriveCopy;
    }
  | { ok: false; error: string };

// Weekly backup result email (app/api/ops/weekly-backup). Success carries
// a 7-day signed download link; the file is also kept in the private
// "backups" bucket, newest 8.
export async function sendBackupEmail(
  toEmail: string,
  data: BackupEmailData
): Promise<boolean> {
  const biz = await getBusiness();
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.error("Cannot send backup email: RESEND_API_KEY is not set.");
    return false;
  }

  const mb = (n: number) => (n / (1024 * 1024)).toFixed(1);

  const html = data.ok
    ? `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 18px; font-weight: bold;">Weekly backup saved</p>
      <p>${escapeHtml(data.fileName)} (${mb(data.bytes)} MB): ${data.tables} tables, ${data.rows.toLocaleString("en-US")} rows.</p>
      ${
        data.failedTables.length > 0
          ? `<p style="color: #b42318;"><strong>${data.failedTables.length} table${data.failedTables.length === 1 ? "" : "s"} could not be saved:</strong> ${escapeHtml(data.failedTables.join(", "))}</p>`
          : ""
      }
      ${
        data.downloadUrl
          ? `<p><a href="${data.downloadUrl}">Download the backup</a> (link works for 7 days).</p>`
          : "<p>The file is stored in the private backups bucket.</p>"
      }
      ${
        !data.drive.connected
          ? ""
          : data.drive.error
            ? `<p style="color: #b42318;"><strong>The Google Drive copy failed:</strong> ${escapeHtml(data.drive.error)}</p>`
            : "<p>A copy is in your Google Drive.</p>"
      }
      <p>The newest 8 weekly backups are kept automatically.</p>
    </div>`
    : `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734;">
      <p style="font-size: 18px; font-weight: bold; color: #b42318;">Weekly backup FAILED</p>
      <p>${escapeHtml(data.error)}</p>
      <p>You can still download one by hand from Settings, or open System Health for details.</p>
    </div>`;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader(biz.name),
        to: toEmail,
        subject: data.ok
          ? `Weekly backup saved (${data.fileName})`
          : "Weekly backup FAILED",
        html,
      }),
    });

    if (!response.ok) {
      console.error("Backup email failed:", response.status, await response.text());
      return false;
    }

    return true;
  } catch (error) {
    console.error("Backup email error:", error);
    return false;
  }
}
