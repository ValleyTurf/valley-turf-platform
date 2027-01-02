// Emails to and from customers, read from Gmail (Ryan, 2026-12-27: "I
// wouldn't want all my emails in the CRM, but ones that match the emails
// to/from customers"). Every search names customers' addresses
// (gmailQuery), so nothing else in the mailbox is ever asked for.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { parseAddressList } from "@/lib/gmailForwardLogic";
import { customerAddresses, gmailQuery, lookBack, toEmailRow, type EmailRow, type GmailMessage } from "@/lib/gmailLogic";
import { SAVE_EVERY_MS, SAVE_SIZE, SEARCH_SIZE, SLOW_DOWN } from "@/lib/gmailPace";
import { accessTokenFromRefresh, getGoogleConnection, listGmailMailboxes } from "@/lib/googleOAuth";
import { inBatches } from "@/lib/inBatches";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { startEarly } from "@/lib/startEarly";
import { supabaseServer } from "@/lib/supabase-server";

const API = "https://gmail.googleapis.com/gmail/v1/users/me/";
const AT_ONCE = 8;
const SHOWN = 300;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function gmailFor(mailbox: string) {
  const connection = await getGoogleConnection(`gmail:${mailbox}`);
  if (!connection) throw new Error("That mailbox isn't connected.");
  const { token } = await accessTokenFromRefresh(connection.refreshToken).catch((error: unknown) => {
    if (error instanceof Error && error.message === "RECONNECT") throw new Error("Google signed this mailbox out. Connect it again.");
    throw error;
  });
  return async function get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`${API}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const data = (await response.json().catch(() => ({}))) as T & { error?: { message?: string; errors?: { reason?: string }[] } };
      if (response.ok) return data;
      const overLimit =
        response.status === 429 ||
        /quota exceeded|rate limit/i.test(data.error?.message ?? "") ||
        data.error?.errors?.some((e) => /rateLimitExceeded/i.test(e.reason ?? ""));
      // The allowance is by the minute, too long to sit here for.
      if (overLimit) throw new Error(SLOW_DOWN);
      if (response.status < 500 || attempt >= 4) throw new Error(data.error?.message ?? `Gmail answered ${response.status}`);
      await wait(1000 * 2 ** attempt);
    }
  };
}

type Get = Awaited<ReturnType<typeof gmailFor>>;

async function listIds(get: Get, query: string): Promise<string[]> {
  const ids: string[] = [];
  let page: string | undefined;
  do {
    const params = new URLSearchParams({ q: query, maxResults: "500", ...(page ? { pageToken: page } : {}) });
    const data = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(`messages?${params}`);
    ids.push(...(data.messages ?? []).map((m) => m.id));
    page = data.nextPageToken;
  } while (page && ids.length < 5000);
  return ids;
}

type People = { customers: Map<string, string>; names: Map<string, string>; ours: (string | null)[] };

async function loadPeople(): Promise<People> {
  type Customer = { jobber_client_id: string | null; full_name: string | null; company_name: string | null; email: string | null };
  type Contact = { jobber_client_id: string | null; email: string | null };
  const [customers, contacts, users, skips, mailboxes] = await Promise.all([
    fetchAllRows<Customer>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id, full_name, company_name, email").order("id").range(from, to)
    ),
    fetchAllRows<Contact>((from, to) =>
      supabaseServer.from("customer_contacts").select("jobber_client_id, email").order("id").range(from, to)
    ),
    supabaseServer.from("users").select("email"),
    supabaseServer.from("gmail_skipped_customers").select("jobber_client_id"),
    listGmailMailboxes(),
  ]);
  // Without the team's addresses or the left-out list, too much would
  // come in, so stop instead.
  const error = customers.error ?? contacts.error ?? users.error ?? skips.error;
  if (error) throw new Error(error.message);
  const ours = [
    ...mailboxes,
    ...(users.data ?? []).map((u) => u.email as string | null),
    ...parseAddressList(process.env.GMAIL_OWN_ADDRESSES),
    ...parseAddressList(process.env.ALERT_EMAIL),
  ];
  return {
    customers: customerAddresses(
      [...customers.data, ...contacts.data].map((r) => ({ clientId: r.jobber_client_id, email: r.email })),
      ours,
      new Set((skips.data ?? []).map((s) => s.jobber_client_id as string))
    ),
    names: new Map(customers.data.flatMap((c) => (c.jobber_client_id ? [[c.jobber_client_id, c.full_name || c.company_name || "Unnamed customer"]] : []))),
    ours,
  };
}

export type FoundCustomer = { clientId: string; name: string; email: string; ids: string[] };

// One slice of customers, with how many emails each has. Reads no email.
export async function findCustomerEmails(mailbox: string, start: number): Promise<{ found: FoundCustomer[]; total: number }> {
  const [get, people] = await Promise.all([gmailFor(mailbox), loadPeople()]);
  const all = [...people.customers];
  const found = await inBatches(all.slice(start, start + SEARCH_SIZE), 1, AT_ONCE, async ([[email, clientId]]) => ({
    clientId,
    name: people.names.get(clientId) ?? "Unnamed customer",
    email,
    ids: await listIds(get, gmailQuery([email])),
  }));
  return { found: found.filter((f) => f.ids.length > 0), total: all.length };
}

async function saveMessages(get: Get, mailbox: string, ids: string[], people: People): Promise<number> {
  const messages = await inBatches(ids, 1, AT_ONCE, ([id]) => get<GmailMessage>(`messages/${encodeURIComponent(id)}?format=full`));
  const rows = new Map<string, EmailRow>();
  for (const message of messages) {
    const row = toEmailRow(message, mailbox, people.ours, people.customers);
    if (row) rows.set(row.id, row);
  }
  if (rows.size === 0) return 0;
  const { error } = await supabaseServer
    .from("customer_emails")
    .upsert([...rows.values()], { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return rows.size;
}

export async function saveCustomerEmails(mailbox: string, ids: string[]): Promise<number> {
  const [get, people] = await Promise.all([gmailFor(mailbox), loadPeople()]);
  return saveMessages(get, mailbox, ids, people);
}

type Mailbox = { email: string; last_checked_at: string | null; last_error: string | null; history_id?: string | null };

// Every 10 minutes, for every mailbox whose history has been brought in.
// Gmail's own marker moves when anything in the mailbox does, so most checks
// are one question: nothing changed, done.
export async function checkMailboxes(): Promise<{ saved: number; errors: string[] }> {
  const { data, error } = await supabaseServer.from("gmail_mailboxes").select("*");
  // Nothing set up yet (or migration 167 not run) isn't a failure.
  if (error || !data?.length) return { saved: 0, errors: [] };
  const connected = new Set(await listGmailMailboxes());
  let everyone: Promise<People> | null = null;
  let saved = 0;
  const errors: string[] = [];
  for (const mailbox of data as Mailbox[]) {
    const { email } = mailbox;
    if (!connected.has(email)) continue;
    const now = new Date();
    let problem: string | null = null;
    let marker: string | null = null;
    try {
      const get = await gmailFor(email);
      marker = (await get<{ historyId?: string }>("profile")).historyId ?? null;
      const since = lookBack(mailbox.last_checked_at, now, phoenixDayOf);
      const unchanged = marker !== null && marker === mailbox.history_id && !mailbox.last_error && since instanceof Date;
      if (!unchanged) {
        const people = await (everyone ??= startEarly(loadPeople()));
        const ids = (await inBatches([...people.customers.keys()], 15, AT_ONCE, (batch) => listIds(get, gmailQuery(batch, since)))).flat();
        const wanted = [...new Set(ids)];
        for (let at = 0; at < wanted.length; at += SAVE_SIZE) {
          if (at > 0) await wait(SAVE_EVERY_MS);
          saved += await saveMessages(get, email, wanted.slice(at, at + SAVE_SIZE), people);
        }
      }
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
      // The next check starts from the last good one.
      if (problem === SLOW_DOWN) problem = "Google was busy. It will catch up on the next check.";
      errors.push(`${email}: ${problem}`);
    }
    await supabaseServer
      .from("gmail_mailboxes")
      .update({
        last_error: problem,
        ...(problem ? {} : { last_checked_at: now.toISOString(), ...("history_id" in mailbox ? { history_id: marker } : {}) }),
      })
      .eq("email", email);
  }
  return { saved, errors };
}

export type CustomerEmail = Pick<EmailRow, "id" | "direction" | "from_email" | "subject" | "body" | "attachments" | "sent_at">;

// Newest first. Empty until migration 167 has been run.
export async function loadCustomerEmails(clientId: string): Promise<CustomerEmail[]> {
  const { data, error } = await supabaseServer
    .from("customer_emails")
    .select("id, direction, from_email, subject, body, attachments, sent_at")
    .eq("jobber_client_id", clientId)
    .order("sent_at", { ascending: false })
    .limit(SHOWN);
  return error ? [] : (data as CustomerEmail[]);
}

export const emailText = (email: CustomerEmail) =>
  [email.body, email.attachments.length ? `Attached: ${email.attachments.join(", ")}` : null].filter(Boolean).join("\n\n") || null;
