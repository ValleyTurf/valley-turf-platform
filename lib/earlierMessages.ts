// Texts and emails from before this app, saved from the old system
// (migration 166). Read only: nothing adds to them any more.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

const SHOWN = 500;

export type EarlierMessage = {
  id: string;
  channel: "sms" | "email";
  direction: "inbound" | "outbound";
  type: string;
  subject: string | null;
  body: string | null;
  sent_by: string | null;
  sent_at: string;
  opened_on: string | null;
};

// Newest first.
export async function loadEarlierMessages(clientId: string): Promise<EarlierMessage[]> {
  const { data, error } = await supabaseServer
    .from("jobber_messages")
    .select("id, channel, direction, type, subject, body, sent_by, sent_at, opened_on")
    .eq("jobber_client_id", clientId)
    .order("sent_at", { ascending: false })
    .limit(SHOWN);
  if (error) return [];
  // Reminders and receipts the old system sent by itself carry its name.
  return (data as EarlierMessage[]).map((m) => (/^jobber\b/i.test(m.sent_by ?? "") ? { ...m, sent_by: "Automatic" } : m));
}
