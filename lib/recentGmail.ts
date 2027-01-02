// Emails to and from customers that went through Gmail (lib/gmail.ts brings
// them in), for the lists in Messages. Shared by everything on one page load.
import "server-only";
import { cache } from "react";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";

export type RecentGmail = { clientId: string; direction: "inbound" | "outbound"; subject: string | null; body: string | null; sentAt: string };

type Row = { jobber_client_id: string | null; direction: "inbound" | "outbound"; subject: string | null; body: string | null; sent_at: string };

// The last 30 days, newest first.
export const loadRecentGmail = cache(async (): Promise<RecentGmail[]> => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await fetchAllRows<Row>((from, to) =>
    supabaseServer
      .from("customer_emails")
      .select("jobber_client_id, direction, subject, body, sent_at")
      .gte("sent_at", since)
      .order("sent_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  // Nothing brought in yet shouldn't take Messages down.
  if (error) return [];
  return data.flatMap((row) =>
    row.jobber_client_id
      ? { clientId: row.jobber_client_id, direction: row.direction, subject: row.subject, body: row.body, sentAt: new Date(row.sent_at).toISOString() }
      : [],
  );
});
