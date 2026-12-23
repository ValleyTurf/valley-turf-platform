// Unfinished website quote forms for Leads and the daily email
// (quote_drafts, migration 150). Rules in lib/quoteDraftLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { normalizeEmail, normalizePhone } from "@/lib/matching";
import { DRAFT_KEEP_DAYS, DRAFT_QUIET_MINUTES, draftWasFinished } from "@/lib/quoteDraftLogic";

export type QuoteDraft = {
  id: string;
  created_at: string;
  updated_at: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  street: string | null;
  city: string | null;
  zip: string | null;
  turf_size_range: string | null;
  notes: string | null;
  how_heard: string | null;
  last_field: string | null;
  attribution: unknown;
};

// Newest first; one per person. Empty before migration 150 is run.
export async function listQuoteDrafts(): Promise<QuoteDraft[]> {
  const oldest = new Date(Date.now() - DRAFT_KEEP_DAYS * 86_400_000).toISOString();
  const quiet = new Date(Date.now() - DRAFT_QUIET_MINUTES * 60_000).toISOString();
  const [draftsResult, leadsResult] = await Promise.all([
    supabaseServer
      .from("quote_drafts")
      .select("*")
      .gte("updated_at", oldest)
      .lte("updated_at", quiet)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabaseServer
      .from("leads")
      .select("phone, email, created_at")
      .gte("created_at", oldest)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  if (draftsResult.error) {
    console.error("Unfinished quote forms lookup failed:", draftsResult.error.message);
    return [];
  }

  const leads = (leadsResult.data ?? []) as { phone: string | null; email: string | null; created_at: string | null }[];
  const seen = new Set<string>();
  return ((draftsResult.data ?? []) as QuoteDraft[]).filter((draft) => {
    if (draftWasFinished(draft, leads)) return false;
    const keys = [normalizePhone(draft.phone), normalizeEmail(draft.email)].filter((k): k is string => !!k);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

// The form was sent: its draft is no longer needed.
export async function clearQuoteDraft(id: string | null | undefined): Promise<void> {
  if (!id) return;
  const { error } = await supabaseServer.from("quote_drafts").delete().eq("id", id);
  if (error) console.error("quote draft cleanup failed:", error.message);
}

export async function deleteOldQuoteDrafts(): Promise<void> {
  const oldest = new Date(Date.now() - DRAFT_KEEP_DAYS * 86_400_000).toISOString();
  const { error } = await supabaseServer.from("quote_drafts").delete().lt("updated_at", oldest);
  if (error) console.error("old quote drafts cleanup failed:", error.message);
}
