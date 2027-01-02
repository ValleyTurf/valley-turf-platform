// Pure helpers for reading customer emails out of Gmail (lib/gmail.ts).
import { stripHtml, stripQuotedReplyText } from "@/lib/emailText";
import { extractEmail, isAutomatedSender } from "@/lib/gmailForwardLogic";

const LONGEST = 20_000;

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: GmailPart[];
};
export type GmailMessage = { id: string; internalDate?: string; labelIds?: string[]; payload?: GmailPart };

export type EmailRow = {
  id: string;
  jobber_client_id: string;
  mailbox: string;
  direction: "inbound" | "outbound";
  from_email: string;
  subject: string | null;
  body: string | null;
  attachments: string[];
  sent_at: string;
};

// Customers' addresses, first one wins. Never our own people: a test
// customer under Ryan's address would pull in his whole mailbox.
export function customerAddresses(
  rows: { clientId: string | null; email: string | null }[],
  ours: (string | null)[],
  skipped: Set<string>
): Map<string, string> {
  const own = new Set(ours.map(extractEmail));
  const found = new Map<string, string>();
  for (const { clientId, email } of rows) {
    const address = extractEmail(email);
    if (!clientId || !address || skipped.has(clientId) || own.has(address) || isAutomatedSender(address)) continue;
    // A quote or brace would change what Gmail is being asked for.
    if (/["{}()\s]/.test(address) || found.has(address)) continue;
    found.set(address, clientId);
  }
  return found;
}

// Everything to or from these people, and nothing else. `since` is a number of
// days, or the moment to start from.
export function gmailQuery(addresses: string[], since?: number | Date): string {
  const when = since instanceof Date ? ` after:${Math.floor(since.getTime() / 1000)}` : since ? ` newer_than:${since}d` : "";
  const terms = addresses.flatMap((a) => [`from:"${a}"`, `to:"${a}"`, `cc:"${a}"`]);
  return `{${terms.join(" ")}} -in:drafts -in:chats${when}`;
}

function addressesIn(header: string): string[] {
  return (header.match(/[^\s<>,;:"']+@[^\s<>,;"']+/g) ?? []).map(extractEmail).filter((a): a is string => a !== null);
}

const decode = (data: string) => Buffer.from(data, "base64url").toString("utf8");

function walk(part: GmailPart | undefined, visit: (part: GmailPart) => void): void {
  if (!part) return;
  visit(part);
  for (const child of part.parts ?? []) walk(child, visit);
}

// null when it isn't between us and a customer: a newsletter, or a third
// person who copied both of us.
export function toEmailRow(message: GmailMessage, mailbox: string, ours: (string | null)[], customers: Map<string, string>): EmailRow | null {
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
  const from = extractEmail(header("from"));
  if (!from || !message.internalDate) return null;
  if (message.labelIds?.some((label) => label === "DRAFT" || label === "SPAM" || label === "TRASH")) return null;

  const own = new Set([mailbox, ...ours].map(extractEmail));
  let clientId = customers.get(from);
  const inbound = clientId !== undefined;
  if (inbound) {
    if (header("list-unsubscribe")) return null;
  } else {
    if (!own.has(from)) return null;
    const to = [...addressesIn(header("to")), ...addressesIn(header("cc"))];
    clientId = to.map((address) => customers.get(address)).find((id) => id !== undefined);
  }
  if (!clientId) return null;

  let plain = "";
  let html = "";
  const attachments: string[] = [];
  walk(message.payload, (part) => {
    if (part.filename) {
      // Logos in a signature aren't attachments anyone would look for.
      const inline = part.headers?.some((h) => h.name.toLowerCase() === "content-id");
      if (!(inline && part.mimeType?.startsWith("image/"))) attachments.push(part.filename.slice(0, 200));
    } else if (part.body?.data) {
      if (part.mimeType === "text/plain") plain += decode(part.body.data);
      else if (part.mimeType === "text/html") html += decode(part.body.data);
    }
  });
  const text = (plain.trim() || stripHtml(html)).replace(/\r\n/g, "\n");
  const body = (stripQuotedReplyText(text) || text).replace(/\u0000/g, "").trim().slice(0, LONGEST);

  return {
    // The same email in two of our mailboxes has the same Message-ID.
    id: header("message-id").trim().slice(0, 500) || `${mailbox}:${message.id}`,
    jobber_client_id: clientId,
    mailbox,
    direction: inbound ? "inbound" : "outbound",
    from_email: from,
    subject: header("subject").trim().slice(0, 500) || null,
    body: body || null,
    attachments,
    sent_at: new Date(Number(message.internalDate)).toISOString(),
  };
}

// An out-of-office or a calendar answer isn't somebody waiting on us.
export const isAutomaticReply = (subject: string | null) =>
  /^\s*(re:\s*)?(automatic reply|auto(matic)?[- ]?(reply|response)|out of (the )?office|accepted:|declined:|tentative(ly accepted)?:)/i.test(subject ?? "");

// How far back a check has to look: a few days on the first one of the day, so
// a missed stretch is always made up, then only since the last one, with an
// hour's overlap for mail that came in slowly.
export function lookBack(lastChecked: string | null, now: Date, dayOf: (iso: string) => string): number | Date {
  if (!lastChecked || dayOf(lastChecked) !== dayOf(now.toISOString())) return 4;
  return new Date(Date.parse(lastChecked) - 3_600_000);
}
