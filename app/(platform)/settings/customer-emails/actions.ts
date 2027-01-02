"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/currentUser";
import { findCustomerEmails, saveCustomerEmails, type FoundCustomer } from "@/lib/gmail";
import { listGmailMailboxes } from "@/lib/googleOAuth";
import { supabaseServer } from "@/lib/supabase-server";

const PAGE = "/settings/customer-emails";
const MOST = 100;

type Result<T> = ({ error: null } & T) | { error: string };

async function attempt<T>(mailbox: string, work: () => Promise<T>): Promise<Result<T>> {
  await requireAdmin();
  try {
    if (!(await listGmailMailboxes()).includes(mailbox)) return { error: "That mailbox isn't connected." };
    return { error: null, ...(await work()) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export async function findEmails(mailbox: string, start: number): Promise<Result<{ found: FoundCustomer[]; total: number }>> {
  return attempt(mailbox, () => findCustomerEmails(mailbox, Math.max(0, Math.floor(start) || 0)));
}

// Saves who was left out before anything is read, so their mail never is.
export async function startMailbox(mailbox: string, leaveOut: string[]): Promise<Result<object>> {
  return attempt(mailbox, async () => {
    const rows = [...new Set(leaveOut)].map((jobber_client_id) => ({ jobber_client_id }));
    if (rows.length > 0) {
      const { error } = await supabaseServer.from("gmail_skipped_customers").upsert(rows, { onConflict: "jobber_client_id" });
      if (error) throw new Error(error.message);
      // From an earlier run, if they were left in then.
      const { error: removeError } = await supabaseServer.from("customer_emails").delete().in("jobber_client_id", [...new Set(leaveOut)]);
      if (removeError) throw new Error(removeError.message);
    }
    return {};
  });
}

export async function saveEmails(mailbox: string, ids: string[]): Promise<Result<{ saved: number }>> {
  return attempt(mailbox, async () => ({ saved: await saveCustomerEmails(mailbox, ids.slice(0, MOST)) }));
}

// The regular check only starts once the history is all in.
export async function finishMailbox(mailbox: string): Promise<Result<object>> {
  return attempt(mailbox, async () => {
    const { error } = await supabaseServer
      .from("gmail_mailboxes")
      .upsert({ email: mailbox, last_checked_at: new Date().toISOString(), last_error: null }, { onConflict: "email" });
    if (error) throw new Error(error.message);
    revalidatePath(PAGE);
    return {};
  });
}

export async function includeCustomer(clientId: string): Promise<void> {
  await requireAdmin();
  const { error } = await supabaseServer.from("gmail_skipped_customers").delete().eq("jobber_client_id", clientId);
  if (error) throw new Error(error.message);
  revalidatePath(PAGE);
}
