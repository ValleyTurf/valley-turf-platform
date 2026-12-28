// Reads and fills jobber_messages (migration 166).
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { customerFinder, toMessageRow, type KnownCustomer, type MessageRow, type SavedMessage } from "@/lib/jobberMessagesLogic";
import { supabaseServer } from "@/lib/supabase-server";

const SHOWN = 500;

export type JobberMessage = Pick<MessageRow, "id" | "channel" | "direction" | "type" | "subject" | "body" | "sent_by" | "sent_at" | "opened_on">;

// Newest first. Empty until migration 166 has been run.
export async function loadJobberMessages(clientId: string): Promise<JobberMessage[]> {
  const { data, error } = await supabaseServer
    .from("jobber_messages")
    .select("id, channel, direction, type, subject, body, sent_by, sent_at, opened_on")
    .eq("jobber_client_id", clientId)
    .order("sent_at", { ascending: false })
    .limit(SHOWN);
  return error ? [] : (data as JobberMessage[]);
}

export type JobberMessageCounts = { saved: number; withWording: number; unmatched: number };

// null until migration 166 has been run.
export async function countJobberMessages(): Promise<JobberMessageCounts | null> {
  const count = () => supabaseServer.from("jobber_messages").select("id", { count: "exact", head: true });
  const [saved, withWording, unmatched] = await Promise.all([
    count(),
    count().not("body", "is", null),
    count().is("jobber_client_id", null),
  ]);
  if (saved.error) return null;
  return { saved: saved.count ?? 0, withWording: withWording.count ?? 0, unmatched: unmatched.count ?? 0 };
}

export async function loadKnownCustomers(): Promise<KnownCustomer[]> {
  type Customer = { jobber_client_id: string | null; full_name: string | null; company_name: string | null; phone: string | null; email: string | null };
  type Contact = { jobber_client_id: string | null; phone: string | null; email: string | null };
  const [customers, contacts] = await Promise.all([
    fetchAllRows<Customer>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id, full_name, company_name, phone, email").order("id").range(from, to)
    ),
    fetchAllRows<Contact>((from, to) =>
      supabaseServer.from("customer_contacts").select("jobber_client_id, phone, email").order("id").range(from, to)
    ),
  ]);
  const error = customers.error ?? contacts.error;
  if (error) throw new Error(error.message);
  const known = new Map<string, KnownCustomer>();
  for (const c of customers.data) {
    if (c.jobber_client_id) {
      known.set(c.jobber_client_id, { id: c.jobber_client_id, names: [c.full_name, c.company_name], contacts: [c.phone, c.email] });
    }
  }
  for (const c of contacts.data) if (c.jobber_client_id) known.get(c.jobber_client_id)?.contacts.push(c.phone, c.email);
  return [...known.values()];
}

// Safe to run twice: a message is only ever saved once, and one whose
// wording is already here is never replaced by one without it.
export async function saveJobberMessages(messages: SavedMessage[]): Promise<void> {
  const find = customerFinder(await loadKnownCustomers());
  const rows = messages
    .map(toMessageRow)
    .filter((row): row is MessageRow => row !== null)
    .map((row) => ({ ...row, jobber_client_id: find(row) }));
  const groups = [
    { rows: rows.filter((r) => r.body === null), ignoreDuplicates: true },
    { rows: rows.filter((r) => r.body !== null), ignoreDuplicates: false },
  ];
  for (const { rows: batch, ignoreDuplicates } of groups) {
    if (batch.length === 0) continue;
    const { error } = await supabaseServer.from("jobber_messages").upsert(batch, { onConflict: "id", ignoreDuplicates });
    if (error) throw new Error(error.message);
  }
}
