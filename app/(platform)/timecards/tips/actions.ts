"use server";

// Sets who got a tip by hand (tip_assignments, migration 149), for tips
// with no crew on the visit. Payroll data, so manager/admin only and
// every change goes to the audit log.
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { requireCan } from "@/lib/access";
import { recordAuditLog } from "@/lib/auditLog";

type Result = { error: string | null };

export async function setTipPeople(paymentIds: string[], userIds: string[]): Promise<Result> {
  let actor;
  try {
    actor = await requireCan("crew_timeclock");
  } catch {
    return { error: "Manager access required." };
  }
  const payments = [...new Set(paymentIds)].filter(Boolean).slice(0, 500);
  const people = [...new Set(userIds)].filter(Boolean);
  if (payments.length === 0) return { error: "Pick at least one tip." };

  // Save the new people first, then drop anyone no longer on the tip, so a
  // failure part way never leaves a tip with nobody.
  if (people.length > 0) {
    const { error } = await supabaseServer.from("tip_assignments").upsert(
      payments.flatMap((paymentId) =>
        people.map((userId) => ({ jobber_payment_id: paymentId, user_id: userId, assigned_by_name: actor.name }))
      ),
      { onConflict: "jobber_payment_id,user_id" }
    );
    if (error) return { error: `Couldn't save: ${error.message}` };
  }
  for (let i = 0; i < payments.length; i += 100) {
    let query = supabaseServer.from("tip_assignments").delete().in("jobber_payment_id", payments.slice(i, i + 100));
    if (people.length > 0) query = query.not("user_id", "in", `(${people.join(",")})`);
    const { error } = await query;
    if (error) return { error: `Couldn't save: ${error.message}` };
  }

  await recordAuditLog({
    actor,
    action: people.length > 0 ? "update" : "delete",
    entityType: "tip_assignment",
    entityLabel: `${payments.length} tip${payments.length === 1 ? "" : "s"}`,
    after: { payments: payments.length, people: people.join(", ") || "none" },
    note: people.length > 0 ? "Set who got these tips" : "Cleared who got these tips",
  });

  revalidatePath("/crew-status");
  revalidatePath("/timecards/tips");
  return { error: null };
}
