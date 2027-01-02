"use server";

// "How did you hear about us?" for the pop-up and quote forms, which are
// client components used on many pages: they ask for the list when they
// open instead of every page having to pass it down.
import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/auditLog";
import { getCurrentUser } from "@/lib/currentUser";
import { requireCan } from "@/lib/access";
import { isReferralSource, listActiveReferralSources, type ReferralSourceOption } from "@/lib/referralSource";
import { supabaseServer } from "@/lib/supabase-server";

export async function getReferralSourceOptions(): Promise<ReferralSourceOption[]> {
  if (!(await getCurrentUser())) return [];
  return listActiveReferralSources();
}

// Marketing Return > New customers with no source. Only fills a blank, so
// it can never overwrite an answer someone already recorded.
export async function setMissingReferralSource(
  clientId: string,
  value: string
): Promise<{ error: string | null }> {
  const actor = await requireCan("marketing", "customers_edit");
  if (!(await isReferralSource(value))) return { error: "Pick a source from the list." };

  const { data, error } = await supabaseServer
    .from("customers")
    .update({ referral_source: value })
    .eq("jobber_client_id", clientId)
    .is("referral_source", null)
    .select("full_name")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "This customer already has a source." };

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "customer",
    entityId: clientId,
    entityLabel: (data.full_name as string | null) ?? "Customer",
    before: { referral_source: null },
    after: { referral_source: value },
  });
  return { error: null };
}

// Marketing Return > spend not matched. All of this vendor's spend goes to
// one channel; splits are set up in marketing_spend_rules directly.
export async function addSpendRule(vendor: string, channel: string): Promise<{ error: string | null }> {
  await requireCan("marketing");
  const name = vendor.trim();
  if (!name || !(await isReferralSource(channel))) return { error: "Pick a channel from the list." };
  const { error } = await supabaseServer.from("marketing_spend_rules").insert({ vendor: name, channel });
  if (error) return { error: error.message };
  revalidatePath("/revenue/marketing-return");
  return { error: null };
}

export async function removeSpendRule(id: string): Promise<{ error: string | null }> {
  await requireCan("marketing");
  const { error } = await supabaseServer.from("marketing_spend_rules").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/revenue/marketing-return");
  return { error: null };
}
