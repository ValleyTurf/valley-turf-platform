"use server";

// Buttons on Leads > "Didn't finish the quote form".
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import { recordAuditLog } from "@/lib/auditLog";
import { splitName } from "@/lib/personName";
import { channelFromAttribution, sanitizeAttribution } from "@/lib/leadAttributionLogic";
import type { QuoteDraft } from "@/lib/quoteDrafts";

type Result = { error: string | null };

async function allowedUser() {
  const user = await getCurrentUser();
  if (!user) return null;
  return isPathAllowedForRole("/leads", user.role, await getRolePermissions()) ? user : null;
}

export async function addDraftAsLead(id: string): Promise<Result> {
  const actor = await allowedUser();
  if (!actor) return { error: "You don't have access to Leads." };

  const { data } = await supabaseServer.from("quote_drafts").select("*").eq("id", id).maybeSingle();
  const draft = data as QuoteDraft | null;
  if (!draft) return { error: "That one is already gone. Refresh the page." };

  const { firstName, lastName } = splitName(draft.full_name ?? "");
  const attribution = sanitizeAttribution(draft.attribution);
  const { data: lead, error } = await supabaseServer
    .from("leads")
    .insert({
      first_name: firstName || null,
      last_name: lastName || null,
      email: draft.email,
      phone: draft.phone,
      address: draft.street,
      city: draft.city,
      state: draft.street || draft.city ? "AZ" : null,
      zip: draft.zip,
      source: "Unfinished Website Form",
      notes: draft.notes,
      status: "New",
      turf_size_range: draft.turf_size_range,
      // They never sent the form, so they never agreed to texts.
      sms_consent: false,
      ...(draft.how_heard ? { how_heard: draft.how_heard } : {}),
      ...(attribution ? { attribution, auto_channel: channelFromAttribution(attribution) } : {}),
    })
    .select("id")
    .single();
  if (error || !lead) return { error: `Couldn't add the lead: ${error?.message ?? "unknown error"}` };

  await supabaseServer.from("quote_drafts").delete().eq("id", id);
  await recordAuditLog({
    actor,
    action: "create",
    entityType: "lead",
    entityId: lead.id as string,
    entityLabel: draft.full_name || draft.email || draft.phone || "Lead",
    note: "Added from an unfinished website quote form",
  });
  revalidatePath("/leads");
  revalidatePath("/quotes");
  return { error: null };
}

export async function dismissDraft(id: string): Promise<Result> {
  if (!(await allowedUser())) return { error: "You don't have access to Leads." };
  const { error } = await supabaseServer.from("quote_drafts").delete().eq("id", id);
  if (error) return { error: `Couldn't dismiss it: ${error.message}` };
  revalidatePath("/leads");
  revalidatePath("/quotes");
  return { error: null };
}
