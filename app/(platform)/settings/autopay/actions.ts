"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { supabaseServer } from "@/lib/supabase-server";

// Turns automatic invoicing on completed visits on or off (lib/autoInvoice.ts).
export async function setAutoInvoice(formData: FormData): Promise<void> {
  const actor = await requireAdmin();
  const enabled = formData.get("enabled") === "true";

  const { error } = await supabaseServer
    .from("auto_invoice_settings")
    .upsert({ id: 1, enabled, updated_at: new Date().toISOString() }, { onConflict: "id" });

  if (error) {
    redirect(
      `/settings/autopay?error=${encodeURIComponent(
        /auto_invoice_settings/.test(error.message) ? "Run migration 137 in Supabase first." : error.message
      )}`
    );
  }

  await recordAuditLog({
    actor,
    action: "update",
    entityType: "auto_invoice_settings",
    entityLabel: `Automatic invoicing turned ${enabled ? "on" : "off"}`,
    after: { enabled },
  });

  revalidatePath("/settings/autopay");
  redirect("/settings/autopay");
}
