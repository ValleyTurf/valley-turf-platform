"use server";

import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/auditLog";
import { getCurrentUser } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";

// Retiring only moves a link to the bottom of the page. Anything already
// printed keeps working and keeps counting.
export async function setRetired(id: string, retired: boolean): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();
  if (!actor) return { error: "Sign in again" };

  const { data, error } = await supabaseServer
    .from("campaigns")
    .update({ retired_at: retired ? new Date().toISOString() : null })
    .eq("id", id)
    .select("name")
    .maybeSingle();
  if (error) {
    console.error("Retire campaign failed:", error.message);
    return { error: /retired_at/.test(error.message) ? "Run migration 176" : "Try again" };
  }

  await recordAuditLog({ actor, action: "update", entityType: "campaign", entityId: id, entityLabel: data?.name ?? null, note: retired ? "Retired" : "Brought back" });
  revalidatePath("/codes");
  return { error: null };
}
