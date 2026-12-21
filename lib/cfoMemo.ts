// AI CFO monthly memo (migration 145; Ryan, 2026-12-20). Gathers the
// month's numbers (lib/cfoFacts.ts), asks Claude to write a short plain-
// English memo from them (lib/cfoMemoLogic.ts has the instructions), and
// saves it. Written automatically on the 1st for the month that just
// ended (from the daily-digest cron) and emailed to the daily-email
// recipients; it can also be written or rewritten for any month from
// Reports > CFO Memo.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { getAnthropicClient, COPILOT_MODEL } from "@/lib/anthropic";
import { getBusiness } from "@/lib/business";
import { getBaseUrl } from "@/lib/baseUrl";
import { gatherCfoFacts, type CfoFacts } from "@/lib/cfoFacts";
import { memoSystemPrompt, monthLabel } from "@/lib/cfoMemoLogic";

export type CfoMemo = {
  month: string;
  memo: string;
  facts: CfoFacts;
  createdAt: string;
  createdByName: string | null;
  emailedAt: string | null;
};

type MemoRow = {
  month: string;
  memo: string;
  facts: CfoFacts;
  created_at: string;
  created_by_name: string | null;
  emailed_at: string | null;
};

function toMemo(row: MemoRow): CfoMemo {
  return {
    month: row.month,
    memo: row.memo,
    facts: row.facts,
    createdAt: row.created_at,
    createdByName: row.created_by_name,
    emailedAt: row.emailed_at,
  };
}

export async function getCfoMemo(month: string): Promise<CfoMemo | null> {
  const { data, error } = await supabaseServer
    .from("cfo_memos")
    .select("month, memo, facts, created_at, created_by_name, emailed_at")
    .eq("month", month)
    .maybeSingle();
  if (error || !data) return null;
  return toMemo(data as MemoRow);
}

export async function listCfoMemoMonths(): Promise<string[]> {
  const { data, error } = await supabaseServer
    .from("cfo_memos")
    .select("month")
    .order("month", { ascending: false })
    .limit(36);
  if (error) return [];
  return (data ?? []).map((r) => r.month as string);
}

export async function writeCfoMemo(
  month: string,
  createdByName: string
): Promise<{ ok: true; memo: CfoMemo } | { ok: false; error: string }> {
  let client;
  try {
    client = getAnthropicClient();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "AI isn't set up." };
  }

  const facts = await gatherCfoFacts(month);
  const biz = await getBusiness();

  let text = "";
  try {
    const response = await client.messages.create({
      model: COPILOT_MODEL,
      max_tokens: 1200,
      system: memoSystemPrompt(biz.name),
      messages: [
        {
          role: "user",
          content: `Facts for ${monthLabel(month)} (JSON):\n${JSON.stringify(facts, null, 2)}`,
        },
      ],
    });
    text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
  } catch (error) {
    return { ok: false, error: `The AI couldn't write the memo: ${error instanceof Error ? error.message : String(error)}` };
  }

  if (!text) return { ok: false, error: "The AI returned an empty memo. Try again." };

  const row = {
    month,
    memo: text,
    facts,
    model: COPILOT_MODEL,
    created_by_name: createdByName,
    created_at: new Date().toISOString(),
    emailed_at: null,
  };

  const { error } = await supabaseServer.from("cfo_memos").upsert(row, { onConflict: "month" });
  if (error) {
    return {
      ok: false,
      error: /cfo_memos/.test(error.message) ? "Run migration 145 in Supabase first." : error.message,
    };
  }

  return { ok: true, memo: toMemo(row as unknown as MemoRow) };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Emails a saved memo to the daily-email recipients.
export async function emailCfoMemo(month: string): Promise<{ sent: number; reason: string | null }> {
  const memo = await getCfoMemo(month);
  if (!memo) return { sent: 0, reason: "No memo for that month." };

  const { data: settings } = await supabaseServer
    .from("daily_digest_settings")
    .select("recipient_emails")
    .eq("id", 1)
    .maybeSingle();
  const recipients = ((settings?.recipient_emails ?? []) as string[]).filter(Boolean);
  if (recipients.length === 0) return { sent: 0, reason: "No daily email recipients set." };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: 0, reason: "RESEND_API_KEY is not set." };

  const biz = await getBusiness();
  const baseUrl = await getBaseUrl();
  const from = `${biz.name} <${process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev"}>`;
  const label = monthLabel(month);
  const html = `
    <div style="font-family: Arial, sans-serif; color: #174734; max-width: 640px;">
      <h2 style="margin: 0 0 12px;">CFO memo: ${escapeHtml(label)}</h2>
      <div style="white-space: pre-wrap; line-height: 1.5;">${escapeHtml(memo.memo)}</div>
      <p style="margin-top: 16px;"><a href="${baseUrl}/revenue/cfo-memo?month=${month}">Open it in the app</a> to see the numbers it was written from.</p>
      <p style="color: #6b705c; font-size: 12px;">Written by AI from your P&amp;L, job costing, recurring revenue and cash numbers. Double-check anything before acting on it.</p>
    </div>`;

  let sent = 0;
  for (const to of recipients) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: `Your ${label} CFO memo`, html }),
    });
    if (response.ok) sent += 1;
    else console.error("CFO memo email failed:", response.status, await response.text());
  }

  if (sent > 0) {
    await supabaseServer.from("cfo_memos").update({ emailed_at: new Date().toISOString() }).eq("month", month);
  }

  return { sent, reason: sent > 0 ? null : "The email didn't send." };
}

// For the daily cron: on the 1st (Phoenix), write and email last month's
// memo if it isn't there yet. Never throws.
export async function runMonthlyCfoMemo(todayPhoenix: string): Promise<string> {
  try {
    if (!todayPhoenix.endsWith("-01")) return "Not the 1st.";
    const [y, m] = todayPhoenix.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    const lastMonth = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

    const existing = await getCfoMemo(lastMonth);
    if (existing?.emailedAt) return "Already sent.";

    if (!existing) {
      const written = await writeCfoMemo(lastMonth, "Automatic (1st of the month)");
      if (!written.ok) return written.error;
    }

    const emailed = await emailCfoMemo(lastMonth);
    return emailed.reason ?? `Sent to ${emailed.sent}.`;
  } catch (error) {
    console.error("Monthly CFO memo failed:", error);
    return error instanceof Error ? error.message : String(error);
  }
}
