// Quotes still sitting in draft, never sent (Ryan, 2026-12-12: "I keep
// forgetting to send quotes"). Shown on the Quotes page, in the daily
// email, and as a morning push.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getUnreadMessageCount } from "@/lib/contactHistory";
import { sendPush } from "@/lib/webPush";

// A quote being written right now isn't forgotten yet.
const FORGOTTEN_AFTER_MINUTES = 60;

export type DraftQuote = { id: string; recipientName: string; createdAt: string; total: number };

export async function listUnsentDraftQuotes(): Promise<DraftQuote[]> {
  const before = new Date(Date.now() - FORGOTTEN_AFTER_MINUTES * 60_000).toISOString();

  const { data } = await supabaseServer
    .from("quotes")
    .select("id, recipient_name, created_at, price_total")
    .eq("status", "draft")
    .lt("created_at", before)
    .order("created_at", { ascending: true })
    .limit(200);

  return (data ?? []).map((row) => ({
    id: row.id as string,
    recipientName: (row.recipient_name as string | null) ?? "Unknown",
    createdAt: row.created_at as string,
    total: Number(row.price_total ?? 0),
  }));
}

export function draftAgeLabel(createdAt: string, now = new Date()): string {
  const hours = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / 3_600_000);
  if (hours < 24) return `${Math.max(1, Math.round(hours))} h`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

// Morning push from the daily email's job. Never throws.
export async function pushUnsentQuotesReminder(): Promise<void> {
  try {
    const drafts = await listUnsentDraftQuotes();
    if (drafts.length === 0) return;

    const names = drafts.slice(0, 4).map((d) => d.recipientName).join(", ");

    await sendPush("unsent_quotes", {
      title: `${drafts.length} quote${drafts.length === 1 ? "" : "s"} not sent yet`,
      body: `${names}${drafts.length > 4 ? ` and ${drafts.length - 4} more` : ""}`,
      url: "/quotes?status=draft",
      badgeCount: await getUnreadMessageCount().catch(() => 0),
    });
  } catch (error) {
    console.error("Unsent quotes reminder failed:", error);
  }
}
