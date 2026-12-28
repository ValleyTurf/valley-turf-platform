"use server";

import { requireAdmin } from "@/lib/currentUser";
import { saveJobberMessages } from "@/lib/jobberMessages";
import type { SavedMessage } from "@/lib/jobberMessagesLogic";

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
