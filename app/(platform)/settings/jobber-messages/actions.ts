"use server";

import { requireAdmin } from "@/lib/currentUser";
import { saveJobberMessages } from "@/lib/jobberMessages";
import type { SavedMessage } from "@/lib/jobberMessagesLogic";
import { saveJobberRecords, saveLeadSources } from "@/lib/jobberRecords";
import type { SavedLead, SavedRecord } from "@/lib/jobberRecordsLogic";

const MOST = 1000;

export async function importMessages(messages: SavedMessage[]): Promise<{ error: string | null }> {
  await requireAdmin();
  if (!Array.isArray(messages) || messages.length > MOST) return { error: "That file isn't the Jobber messages." };
  try {
    await saveJobberMessages(messages);
    return { error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: /jobber_messages/.test(message) ? "Run migration 166 in Supabase first, then try again." : message };
  }
}

const needsSql = (message: string) =>
  /jobber_records|referral_source_fkey|foreign key/.test(message) ? "Run migration 168 in Supabase first, then try again." : message;

export async function importRecords(records: SavedRecord[]): Promise<{ error: string | null }> {
  await requireAdmin();
  if (!Array.isArray(records) || records.length > MOST) return { error: "That file isn't from Jobber." };
  try {
    await saveJobberRecords(records);
    return { error: null };
  } catch (error) {
    return { error: needsSql(error instanceof Error ? error.message : String(error)) };
  }
}

export async function importLeadSources(leads: SavedLead[]): Promise<{ error: string | null; filled: number }> {
  await requireAdmin();
  if (!Array.isArray(leads) || leads.length > 5000) return { error: "That file isn't from Jobber.", filled: 0 };
  try {
    return { error: null, ...(await saveLeadSources(leads)) };
  } catch (error) {
    return { error: needsSql(error instanceof Error ? error.message : String(error)), filled: 0 };
  }
}
