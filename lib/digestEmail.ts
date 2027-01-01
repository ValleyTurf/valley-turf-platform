// The morning email. Only what has something in it: first what needs
// someone, each with a link to where it's handled, then a couple of lines of
// what's happening anyway (Ryan, 2027-01-01; it used to print all 22
// sections, empty or not). Numbers come from lib/dailyDigest.ts.
import type { DailyDigestData } from "@/lib/notifications";

const APP = "https://go.valleyturfrevival.com";

type Section = { title: string; key: keyof DailyDigestData; href: string };

// Most urgent first.
const NEEDS_YOU: Section[] = [
  { title: "Autopay charges that failed", key: "failedAutopayCharges", href: "/invoices?show=unpaid" },
  { title: "Customers waiting on a reply", key: "waitingReplies", href: "/messages?view=needs-reply" },
  { title: "Leads waiting on a quote", key: "waitingLeads", href: "/leads" },
  { title: "Low ratings", key: "lowRatings", href: "/reports/reviews" },
  { title: "Tasks due", key: "dueTasks", href: "/tasks" },
  { title: "Unpaid invoices", key: "unpaidInvoices", href: "/invoices?show=unpaid" },
  { title: "Finished visits to invoice", key: "autoInvoiceSkipped", href: "/invoices/create" },
  { title: "Skipped visits already paid for (refund or credit)", key: "skippedInvoicedVisits", href: "/invoices" },
  { title: "Accepted quotes not on the schedule", key: "quotesApprovedNotScheduled", href: "/quotes?status=accepted" },
  { title: "Quotes never sent", key: "unsentQuotes", href: "/quotes?status=draft" },
  { title: "Started a quote online but didn't finish (call or email, don't text)", key: "unfinishedQuotes", href: "/leads" },
  { title: "Recurring customers with a gap in their schedule", key: "scheduleGaps", href: "/recurring-services" },
  { title: "Visits with no costs logged", key: "unloggedJobCosts", href: "/job-costs" },
  { title: "Visits with no photos", key: "visitsMissingPhotos", href: "/schedule" },
  { title: "Still clocked in", key: "openShifts", href: "/crew-status" },
  { title: "Job timers left running", key: "openTimers", href: "/crew-status" },
  { title: "Texts that didn't go through", key: "failedTexts", href: "/messages" },
  { title: "Truck service due", key: "truckService", href: "/equipment/truck" },
];

const GOOD_TO_KNOW: Section[] = [
  { title: "Charging tomorrow for the month ahead", key: "monthAheadChargesTomorrow", href: "/settings/autopay" },
  { title: "Visit reminders going out this morning", key: "remindersGoingOutToday", href: "/schedule" },
  { title: "Invoiced automatically yesterday", key: "autoInvoiced", href: "/invoices" },
  { title: "Pages that hit an error", key: "pageErrors", href: "/health" },
];

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (amount: number) => `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function sectionHtml({ title, key, href }: Section, data: DailyDigestData): string {
  const { count, sample } = data[key];
  const owed = key === "unpaidInvoices" ? `, ${money(data.unpaidInvoices.totalAmount)}` : "";
  const more = count > sample.length ? `<li style="color: #6b705c;">${count - sample.length} more</li>` : "";
  return `
      <div style="border: 1px solid #e7e2d5; border-radius: 10px; padding: 10px 14px; margin-bottom: 10px;">
        <p style="margin: 0; font-size: 15px;"><a href="${APP}${href}" style="color: #174734; font-weight: bold;">${escapeHtml(title)}</a> <span style="color: #6b705c;">${count}${owed}</span></p>
        <ul style="margin: 6px 0 0; padding-left: 18px; font-size: 13px; line-height: 1.5;">${sample.map((line) => `<li>${escapeHtml(line.replaceAll(" -- ", ", "))}</li>`).join("")}${more}</ul>
      </div>`;
}

export function buildDigestEmail(data: DailyDigestData, dateLabel: string): { subject: string; html: string } {
  const filled = (sections: Section[]) => sections.filter((section) => data[section.key].count > 0);
  const needs = filled(NEEDS_YOU);
  const fyi = filled(GOOD_TO_KNOW);
  const headline = needs.length === 0 ? "Nothing needs you today" : needs.length === 1 ? "1 thing needs you" : `${needs.length} things need you`;

  const html = `
    <div style="font-family: sans-serif; font-size: 14px; color: #174734; max-width: 560px;">
      <p style="margin: 0; font-size: 20px; font-weight: bold;">${headline}</p>
      <p style="margin: 2px 0 16px; color: #6b705c;">${escapeHtml(dateLabel)}</p>
      ${needs.map((section) => sectionHtml(section, data)).join("")}
      ${fyi.length > 0 ? `<p style="margin: 20px 0 8px; font-weight: bold; color: #9c7a20;">Good to know</p>${fyi.map((section) => sectionHtml(section, data)).join("")}` : ""}
    </div>
  `;
  return { subject: `${headline}: ${dateLabel}`, html };
}

// Every part of the data is on one list or the other (tested).
export const DIGEST_KEYS = [...NEEDS_YOU, ...GOOD_TO_KNOW].map((section) => section.key);
