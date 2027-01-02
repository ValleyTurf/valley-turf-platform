export const dynamic = "force-dynamic";
export const revalidate = 0;

import { firstNameToUse } from "@/lib/greeting";
import { deliveryBadge } from "@/lib/textDeliveryStatus";
import { MailIcon, MessageSquareIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { redirect } from "next/navigation";
import { getAccess } from "@/lib/access";
import { isLeftOut } from "@/lib/moneyMessages";
import { canText } from "@/lib/theirCustomers";
import { supabaseServer } from "@/lib/supabase-server";
import { formatDateOnly } from "@/lib/format";
import { markInboundMessagesRead } from "@/lib/contactHistory";
import { emailText, loadCustomerEmails } from "@/lib/gmail";
import { loadEarlierMessages } from "@/lib/earlierMessages";
import { updateServiceRequestStatus } from "./actions";
import { StatusSelect } from "./StatusSelect";
import BookThis from "./BookThis";
import Composer from "./Composer";
import LaterBubble from "./LaterBubble";
import type { SavedReply } from "../SavedReplies";
import { markThreadHandled } from "./replyActions";
import { loadNeedsReply } from "@/lib/needsReply";
import { formatWaiting } from "@/lib/needsReplyLogic";
import BusinessCallButton from "@/app/components/BusinessCallButton";
import { buttonClass } from "@/app/components/ui";
import { loadBookingChoices } from "@/lib/bookFromText";
import { alreadyBooked, findBooking, type TextBooking } from "@/lib/bookingText";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { formatPhone } from "@/lib/phoneFormat";
import { listOpenMessages } from "@/lib/scheduledMessages";
import { whenLabel } from "@/lib/sendLaterLogic";

type PortalMessage = {
  id: string;
  sender: "customer" | "staff";
  sender_name: string | null;
  body: string;
  created_at: string;
};

type InboundEmail = {
  id: string;
  subject: string | null;
  summary: string | null;
  created_at: string;
};

// A staff reply sent via replyToCustomerByEmail (actions.ts) -- these are
// real outbound emails logged to contact_history the same way Compose
// Email on the Customer page logs its sends, so they need to be merged
// into this thread too, or a staff reply would go out but never show up
// here again after the page re-renders.
type OutboundEmail = {
  id: string;
  subject: string | null;
  summary: string | null;
  created_by_name: string | null;
  created_at: string;
};

// Every outbound text this app has sent this customer -- visit
// reminders, "On My Way", invoice sends/reminders, quote follow-ups,
// receipts, etc. (every sendXSms() in lib/notifications.ts). Ryan asked
// to see outgoing texts in Messages, not just email, so this thread
// needs its own query the way outboundEmailsResult already exists below.
type OutboundSms = {
  id: string;
  created_by_name: string | null;
  created_by_user_id: string | null;
  subject: string | null;
  summary: string | null;
  delivery_status: string | null;
  delivery_error_code: string | null;
  created_at: string;
};

// A customer's reply to any text this app sends -- captured via the
// Twilio inbound webhook (app/api/webhooks/twilio/route.ts), matched to
// this customer by phone number and logged to contact_history the same
// shape inbound email replies already use.
type InboundSms = {
  id: string;
  subject: string | null;
  summary: string | null;
  created_at: string;
};

// A single shape both portal chat messages and inbound email replies get
// normalized into so the thread below can render/sort them together --
// emails are always customer-sent (this app only ever logs a customer's
// *reply* as direction: "inbound", never a staff-sent email, into this
// view), so they render on the same side as a customer's chat bubbles.
type ThreadItem = {
  id: string;
  kind: "chat" | "email" | "sms";
  sender: "customer" | "staff";
  senderLabel: string;
  subject: string | null;
  body: string;
  created_at: string;
  delivery?: { label: string; tone: "good" | "bad" } | null;
  // Typed by someone here, not sent by the system: it can have a visit to book.
  typed?: boolean;
};

type PortalServiceRequest = {
  id: string;
  message: string;
  status: string;
  phone: string | null;
  created_at: string;
};

const MESSAGE_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Phoenix",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const OLD_MESSAGE_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" });

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return (phoenixDayOf(value).slice(0, 4) === phoenixToday().slice(0, 4) ? MESSAGE_TIME : OLD_MESSAGE_TIME).format(date);
}

export default async function CustomerMessageThreadPage({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  const jobberClientId = decodeURIComponent(clientId);
  const { can } = await getAccess();
  const inbox = can("messages");
  const writes = await canText(jobberClientId);
  if (!inbox && !writes) redirect("/my-day");
  // Booking a visit from a text can make a new job.
  const books = can("schedule_move") && can("jobs_edit");

  // Viewing the thread counts as reading it: customer chat messages and
  // email/text replies (migration 057) both lose their unread mark, which
  // keeps the inbox and the menu badge in step. Runs alongside the
  // lookups below instead of after them (2026-12-25).
  const needsReplyPromise = loadNeedsReply();
  // A tech reading it from My Day doesn't take it off anyone's list.
  const markReadPromise = !inbox
    ? null
    : Promise.all([
        supabaseServer
          .from("portal_messages")
          .update({ read_at: new Date().toISOString() })
          .eq("jobber_client_id", jobberClientId)
          .eq("sender", "customer")
          .is("read_at", null),
        markInboundMessagesRead(jobberClientId),
      ]);

  const [
    customerResult,
    savedRepliesResult,
    messagesResult,
    requestsResult,
    emailsResult,
    outboundEmailsResult,
    outboundSmsResult,
    inboundSmsResult,
    earlierMessages,
    gmailMessages,
    choices,
    later,
  ] = await Promise.all([
    supabaseServer.from("customers").select("full_name, email, phone").eq("jobber_client_id", jobberClientId).maybeSingle(),

    supabaseServer.from("saved_replies").select("id, title, body").order("created_at", { ascending: true }),

    supabaseServer
      .from("portal_messages")
      .select("id, sender, sender_name, body, created_at")
      .eq("jobber_client_id", jobberClientId)
      // Newest 200 (2026-12-20): ascending + limit kept the OLDEST 200,
      // so a long thread was missing its latest messages.
      .order("created_at", { ascending: false })
      .limit(200),

    supabaseServer
      .from("portal_service_requests")
      .select("id, message, status, phone, created_at")
      .eq("jobber_client_id", jobberClientId)
      .order("created_at", { ascending: false })
      .limit(50),

    // Customer replies to any email this app sends — see
    // lib/replyRouting.ts and the email.received branch in
    // app/api/webhooks/resend/route.ts for how these get here.
    supabaseServer
      .from("contact_history")
      .select("id, subject, summary, created_at")
      .eq("jobber_client_id", jobberClientId)
      .eq("channel", "email")
      .eq("direction", "inbound")
      // Newest 200 (2026-12-20): ascending + limit kept the OLDEST 200,
      // so a long thread was missing its latest messages.
      .order("created_at", { ascending: false })
      .limit(200),

    // Staff replies sent via the Reply box below (replyToCustomerByEmail)
    // and any Compose Email sends from the Customer page -- both log
    // here as channel: "email", direction: "outbound" (logContactHistory's
    // default), so both need to render as this customer's staff-sent
    // messages in the thread.
    supabaseServer
      .from("contact_history")
      .select("id, subject, summary, created_by_name, created_at")
      .eq("jobber_client_id", jobberClientId)
      .eq("channel", "email")
      .eq("direction", "outbound")
      // Newest 200 (2026-12-20): ascending + limit kept the OLDEST 200,
      // so a long thread was missing its latest messages.
      .order("created_at", { ascending: false })
      .limit(200),

    // Outbound texts to this customer -- visit reminders, "On My Way",
    // invoice sends/reminders, quote follow-ups, receipts, etc.
    supabaseServer
      .from("contact_history")
      .select("id, subject, summary, created_by_name, created_by_user_id, delivery_status, delivery_error_code, created_at")
      .eq("jobber_client_id", jobberClientId)
      .eq("channel", "sms")
      .eq("direction", "outbound")
      // Newest 200 (2026-12-20): ascending + limit kept the OLDEST 200,
      // so a long thread was missing its latest messages.
      .order("created_at", { ascending: false })
      .limit(200),

    // Customer replies to any text this app sends -- see
    // app/api/webhooks/twilio/route.ts for how these get here (matched
    // by phone number rather than a reply-routing address like email
    // uses).
    supabaseServer
      .from("contact_history")
      .select("id, subject, summary, created_at")
      .eq("jobber_client_id", jobberClientId)
      .eq("channel", "sms")
      .eq("direction", "inbound")
      // Newest 200 (2026-12-20): ascending + limit kept the OLDEST 200,
      // so a long thread was missing its latest messages.
      .order("created_at", { ascending: false })
      .limit(200),

    loadEarlierMessages(jobberClientId),

    loadCustomerEmails(jobberClientId),

    loadBookingChoices(jobberClientId, can("show_prices")),

    listOpenMessages(jobberClientId),
  ]);

  const savedReplies = (savedRepliesResult.data ?? []) as SavedReply[];
  const [needsReply] = await Promise.all([needsReplyPromise, markReadPromise]);
  const waiting = needsReply.find((thread) => thread.clientId === jobberClientId);

  const customer = customerResult.data as { full_name: string | null; email: string | null; phone: string | null } | null;

  const messages = (messagesResult.data ?? []) as PortalMessage[];
  const requests = inbox ? ((requestsResult.data ?? []) as PortalServiceRequest[]) : [];
  const inboundEmails = (emailsResult.data ?? []) as InboundEmail[];
  const outboundEmails = (outboundEmailsResult.data ?? []) as OutboundEmail[];
  const outboundSms = (outboundSmsResult.data ?? []) as OutboundSms[];
  const inboundSms = (inboundSmsResult.data ?? []) as InboundSms[];

  const everything: ThreadItem[] = [
    ...messages.map((message): ThreadItem => ({
      id: `chat-${message.id}`,
      kind: "chat",
      sender: message.sender,
      senderLabel: message.sender === "staff" ? message.sender_name || "Staff" : customer?.full_name || "Customer",
      subject: null,
      body: message.body,
      created_at: message.created_at,
    })),
    ...inboundEmails.map((email): ThreadItem => ({
      id: `email-${email.id}`,
      kind: "email",
      sender: "customer",
      senderLabel: customer?.full_name || "Customer",
      subject: email.subject,
      body: email.summary || "(No message body.)",
      created_at: email.created_at,
    })),
    ...outboundEmails.map((email): ThreadItem => ({
      id: `outbound-email-${email.id}`,
      kind: "email",
      sender: "staff",
      senderLabel: email.created_by_name || "Staff",
      subject: email.subject,
      body: email.summary || "(No message body.)",
      created_at: email.created_at,
    })),
    ...outboundSms.map((sms): ThreadItem => ({
      id: `outbound-sms-${sms.id}`,
      kind: "sms",
      sender: "staff",
      senderLabel: sms.created_by_name || "Staff",
      subject: sms.subject,
      body: sms.summary || "(No message body.)",
      created_at: sms.created_at,
      delivery: deliveryBadge(sms.delivery_status, sms.delivery_error_code),
      typed: Boolean(sms.created_by_user_id),
    })),
    ...inboundSms.map((sms): ThreadItem => ({
      id: `inbound-sms-${sms.id}`,
      kind: "sms",
      sender: "customer",
      senderLabel: customer?.full_name || "Customer",
      subject: sms.subject,
      body: sms.summary || "(No message body.)",
      created_at: sms.created_at,
    })),
    ...gmailMessages.map((email): ThreadItem => ({
      id: `gmail-${email.id}`,
      kind: "email",
      sender: email.direction === "inbound" ? "customer" : "staff",
      senderLabel: `${email.direction === "inbound" ? customer?.full_name || "Customer" : "Staff"}, in Gmail`,
      subject: email.subject,
      body: emailText(email) ?? "(No message body.)",
      created_at: email.sent_at,
    })),
    // Only what people wrote. The old system's reminders and receipts are under
    // Contact History on the customer's page.
    ...earlierMessages
      .filter((message) => message.body && /^(text|email|message) (from|to) client$/i.test(message.type))
      .map((message): ThreadItem => ({
        id: `jobber-${message.id}`,
        kind: message.channel,
        sender: message.direction === "inbound" ? "customer" : "staff",
        senderLabel: message.direction === "inbound" ? customer?.full_name || "Customer" : message.sent_by || "Staff",
        subject: message.subject,
        body: message.body ?? "",
        created_at: message.sent_at,
      })),
  ].sort(
    // Newest first (Ryan, 2026-12-20): long threads meant scrolling a
    // long way to reach the latest message.
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  const threadItems = everything.filter((item) => !isLeftOut(can, item.subject, item.body));

  const now = new Date();
  const today = phoenixToday(now);

  // The newest text we sent that says when we're coming, if that isn't on the
  // schedule yet.
  let toBook: { id: string; found: TextBooking } | null = null;
  for (const item of threadItems.filter((row) => row.typed).slice(0, 10)) {
    const found = findBooking(item.body, phoenixDayOf(item.created_at));
    if (!found || found.asking) continue;
    if (found.day >= today && !alreadyBooked(choices.options, found)) toBook = { id: item.id, found };
    break;
  }

  const reach = can("show_contact") ? (customer?.phone ? formatPhone(customer.phone) : customer?.email) : null;

  async function markHandledWithId() {
    "use server";
    await markThreadHandled(jobberClientId);
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#eee9dc] px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Link
              href={inbox ? "/messages" : "/my-day"}
              aria-label={inbox ? "All messages" : "Back to My Day"}
              className={`-ml-1 rounded-lg px-1.5 text-xl leading-none hover:bg-[#f7f6f1] ${inbox ? "lg:hidden" : ""}`}
            >
              &larr;
            </Link>
            <span className="truncate">{customer?.full_name || "Unnamed Customer"}</span>
          </h2>
          <p className="text-[13px] text-[#6b705c]">
            {reach}
            {reach && choices.about && <span aria-hidden> &middot; </span>}
            {choices.about}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {customer?.phone && (
            <BusinessCallButton jobberClientId={jobberClientId} className={buttonClass("secondary", "sm")}>
              Call
            </BusinessCallButton>
          )}
          <Link href={`/customers/${encodeURIComponent(jobberClientId)}`} className={buttonClass("secondary", "sm")}>
            Customer Page
          </Link>
        </div>
      </header>

      <div className="max-h-[60%] shrink-0 overflow-visible border-b border-[#eee9dc] px-4 py-3">
        {requests.map((request) => (
          <div
            key={request.id}
            className="mb-3 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#e7e2d5] px-3.5 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <p className="whitespace-pre-wrap">{request.message}</p>
              <p className="mt-1 text-xs text-[#6b705c]">
                Requested {formatDateOnly(request.created_at)}
                {request.phone ? `, ${request.phone}` : ""}
              </p>
            </div>
            <StatusSelect requestId={request.id} jobberClientId={jobberClientId} currentStatus={request.status} action={updateServiceRequestStatus} />
          </div>
        ))}

        {waiting && inbox && writes && (
          <form action={markHandledWithId} className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#faf4e3] px-2.5 py-1 text-xs font-bold text-[#9c7a20]">
              Waiting {formatWaiting(waiting.since, now)}
            </span>
            <button type="submit" className="rounded-full border border-[#d8d3c6] px-3 py-1 text-xs font-bold transition hover:border-[#174734]">
              No Reply Needed
            </button>
          </form>
        )}

        {!writes && <p className="text-sm text-[#6b705c]">Your login can read messages but not send them.</p>}
        {writes && (
          <Composer
            key={jobberClientId}
            clientId={jobberClientId}
            firstName={firstNameToUse(customer?.full_name)}
            savedReplies={savedReplies}
            channels={{ sms: Boolean(customer?.phone), email: Boolean(customer?.email) }}
            choices={choices}
            today={today}
            books={books}
            keepsReplies={can("messages_send")}
          />
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#f7f6f1] p-4">
        {can("messages_send") &&
          later.map((message) => (
            <LaterBubble
              key={`${message.id} ${message.created_at}`}
              message={{
                id: message.id,
                body: message.body,
                sendAt: message.send_at,
                when: whenLabel(message.send_at, now),
                kind: message.channel === "sms" ? "Text" : "Email",
                problem: message.status === "held" || message.status === "failed" ? message.note : null,
                booked: Boolean(message.visit_id),
              }}
            />
          ))}
        {threadItems.length + later.length === 0 && <p className="text-sm text-[#6b705c]">No messages yet.</p>}
        {threadItems.map((item) => {
          const ours = item.sender === "staff";
          const Icon = item.kind === "sms" ? MessageSquareIcon : MailIcon;
          return (
            <div
              key={item.id}
              className={`w-fit max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${ours ? "ml-auto bg-[#174734] text-white" : "bg-white shadow-sm"}`}
            >
              {/* A plain text says enough by itself. */}
              {(item.subject || item.kind === "email") && (
                <p className={`mb-1 text-xs font-bold ${ours ? "text-[#f0d98a]" : "text-[#9c7a20]"}`}>
                  <Icon size={12} className="mr-1 inline -translate-y-px" />
                  {item.subject || "Email"}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words">{item.body}</p>
              <p className={`mt-1 text-xs ${ours ? "text-white/70" : "text-[#6b705c]"}`}>
                {item.senderLabel}, {formatMessageTime(item.created_at)}
                {item.delivery?.tone === "good" && `. ${item.delivery.label}`}
              </p>
              {item.delivery?.tone === "bad" && (
                <p className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">{item.delivery.label}</p>
              )}
              {books && toBook?.id === item.id && (
                <BookThis
                  clientId={jobberClientId}
                  messageId={item.id.startsWith("outbound-sms-") ? item.id.slice("outbound-sms-".length) : null}
                  found={toBook.found}
                  choices={choices}
                  today={today}
                />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
