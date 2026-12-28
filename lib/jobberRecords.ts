// Old Jobber invoices, quotes and lead sources (migration 168).
import "server-only";
import { loadKnownCustomers } from "@/lib/jobberMessages";
import { contactKey, customerFinder } from "@/lib/jobberMessagesLogic";
import { parseItems, toReferralSource, type RecordItem, type SavedLead, type SavedRecord } from "@/lib/jobberRecordsLogic";
import { inBatches } from "@/lib/inBatches";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

type Person = { name: string; phone: string; email: string };

async function personFinder(): Promise<(person: Person) => string | null> {
  const find = customerFinder(await loadKnownCustomers());
  return ({ name, phone, email }) =>
    find({ contact: contactKey(phone), client_name: name }) ?? find({ contact: contactKey(email), client_name: name });
}

const orNull = (text: string) => {
  const clean = text.trim();
  return clean && clean !== "-" ? clean : null;
};

// Safe to run twice.
export async function saveJobberRecords(records: SavedRecord[]): Promise<void> {
  const [find, invoices] = await Promise.all([
    personFinder(),
    // An invoice number says exactly whose it is.
    selectByIds<{ invoice_number: string; jobber_client_id: string | null }>(
      "jobber_invoices",
      "invoice_number, jobber_client_id",
      "invoice_number",
      records.filter((r) => r.kind === "invoice").map((r) => r.number)
    ),
  ]);
  if (invoices.error) throw new Error(invoices.error);
  const owner = new Map(invoices.rows.map((r) => [r.invoice_number, r.jobber_client_id]));
  const rows = records.map((r) => ({
    id: `${r.kind}-${r.number}`,
    kind: r.kind,
    number: r.number,
    jobber_client_id: (r.kind === "invoice" ? owner.get(r.number) : null) ?? find(r),
    client_name: orNull(r.name),
    title: orNull(r.title),
    status: orNull(r.status),
    items: parseItems(r.items),
    total: r.total,
    discount: r.discount,
    notes: orNull(r.notes),
    turf_size: orNull(r.turfSize),
    sent_on: r.sentOn,
    closed_on: r.closedOn,
  }));
  const { error } = await supabaseServer.from("jobber_records").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

// Fills in "how did you hear about us" where it's blank, and never changes
// one that's already set.
export async function saveLeadSources(leads: SavedLead[]): Promise<{ filled: number }> {
  const find = await personFinder();
  const bySource = new Map<string, Set<string>>();
  for (const lead of leads) {
    const source = toReferralSource(lead.source);
    const id = source && find(lead);
    if (id) bySource.set(source, (bySource.get(source) ?? new Set()).add(id));
  }
  let filled = 0;
  for (const [source, ids] of bySource) {
    const counts = await inBatches([...ids], 100, 1, async (batch) => {
      const { data, error } = await supabaseServer
        .from("customers")
        .update({ referral_source: source })
        .in("jobber_client_id", batch)
        .is("referral_source", null)
        .select("jobber_client_id");
      if (error) throw new Error(error.message);
      return data?.length ?? 0;
    });
    filled += counts.reduce((total, n) => total + n, 0);
  }
  return { filled };
}

export type JobberRecord = {
  id: string;
  number: string;
  title: string | null;
  status: string | null;
  items: RecordItem[];
  total: number | string;
  discount: number | string;
  notes: string | null;
  turf_size: string | null;
  sent_on: string | null;
  closed_on: string | null;
};

// Newest first. Empty until migration 168 has been run.
export async function loadJobberRecords(clientId: string, kind: "invoice" | "quote"): Promise<JobberRecord[]> {
  const { data, error } = await supabaseServer
    .from("jobber_records")
    .select("id, number, title, status, items, total, discount, notes, turf_size, sent_on, closed_on")
    .eq("jobber_client_id", clientId)
    .eq("kind", kind)
    .order("sent_on", { ascending: false, nullsFirst: false })
    .limit(200);
  return error ? [] : (data as JobberRecord[]);
}

export async function countJobberRecords(): Promise<{ invoices: number; quotes: number } | null> {
  const count = (kind: string) => supabaseServer.from("jobber_records").select("id", { count: "exact", head: true }).eq("kind", kind);
  const [invoices, quotes] = await Promise.all([count("invoice"), count("quote")]);
  return invoices.error ? null : { invoices: invoices.count ?? 0, quotes: quotes.count ?? 0 };
}
