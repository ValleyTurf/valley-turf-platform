"use server";

// Adding, editing and retiring links and QR codes.
import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/auditLog";
import { requireCan } from "@/lib/access";
import { readLinkInput } from "@/lib/linkInput";
import { supabaseServer } from "@/lib/supabase-server";

type Saved = { error: string | null; slug?: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "");
const channelOf = (form: FormData) => (form.get("channel") === "social" ? "social" : "qr");
const inputOf = (form: FormData) => readLinkInput({ name: text(form, "name"), slug: text(form, "slug"), destination: text(form, "destination") });
const problem = (error: { code?: string; message: string }, slug: string) =>
  error.code === "23505" ? `/r/${slug} is already used. Pick another ending.` : `Couldn't save: ${error.message}`;

// Two with the same ending would leave one of them dead.
async function endingTaken(slug: string, exceptId: string | null): Promise<string | null> {
  const { data, error } = await supabaseServer.from("campaigns").select("id").eq("slug", slug).limit(2);
  if (error) return `Couldn't save: ${error.message}`;
  return (data ?? []).some((row) => row.id !== exceptId) ? `/r/${slug} is already used. Pick another ending.` : null;
}

function refresh() {
  revalidatePath("/revenue/marketing-return");
  revalidatePath("/campaigns/[slug]", "page");
}

export async function createLink(form: FormData): Promise<Saved> {
  const actor = await requireCan("marketing");
  const input = inputOf(form);
  if ("error" in input) return input;

  const taken = await endingTaken(input.slug, null);
  if (taken) return { error: taken };

  const row = { ...input, alias: null, capture_leads: form.get("capture_leads") === "on", channel: channelOf(form) };
  const { data, error } = await supabaseServer.from("campaigns").insert(row).select("id").single();
  if (error) return { error: problem(error, input.slug) };

  await recordAuditLog({ actor, action: "create", entityType: "campaign", entityId: data.id as string, entityLabel: input.name, after: row });
  refresh();
  return { error: null, slug: input.slug };
}

export async function updateLink(id: string, form: FormData): Promise<Saved> {
  const actor = await requireCan("marketing");
  const input = inputOf(form);
  if ("error" in input) return input;
  const taken = await endingTaken(input.slug, id);
  if (taken) return { error: taken };
  const spend = Number(text(form, "spend") || 0);
  if (!Number.isFinite(spend) || spend < 0) return { error: "Spent So Far has to be a dollar amount." };

  const { data: before } = await supabaseServer
    .from("campaigns")
    .select("name, alias, slug, destination, capture_leads, channel, spend")
    .eq("id", id)
    .maybeSingle();
  if (!before) return { error: "That one isn't there anymore." };

  // The older ones have two names: the one shown everywhere (alias) and the
  // one it was made with.
  const firstName = text(form, "first_name").trim();
  const after = {
    ...input,
    name: before.alias ? firstName || (before.name as string) : input.name,
    alias: before.alias ? input.name : null,
    capture_leads: form.get("capture_leads") === "on",
    channel: channelOf(form),
    spend,
  };
  const { error } = await supabaseServer.from("campaigns").update(after).eq("id", id);
  if (error) return { error: problem(error, input.slug) };

  await recordAuditLog({ actor, action: "update", entityType: "campaign", entityId: id, entityLabel: input.name, before, after });
  refresh();
  return { error: null, slug: input.slug };
}

// Retiring only moves it to the closed list. Anything already printed keeps
// working and keeps counting.
export async function setRetired(id: string, retired: boolean): Promise<{ error: string | null }> {
  const actor = await requireCan("marketing");
  const { data, error } = await supabaseServer
    .from("campaigns")
    .update({ retired_at: retired ? new Date().toISOString() : null })
    .eq("id", id)
    .select("name")
    .maybeSingle();
  if (error) {
    console.error("Retire campaign failed:", error.message);
    return { error: "Try again" };
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "campaign",
    entityId: id,
    entityLabel: data?.name ?? null,
    note: retired ? "Retired" : "Brought back",
  });
  refresh();
  return { error: null };
}
