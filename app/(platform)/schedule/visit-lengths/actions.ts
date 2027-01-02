"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCan } from "@/lib/access";
import { recordAuditLog } from "@/lib/auditLog";
import { applyVisitLength } from "@/lib/visitLengths";

function revalidate(): void {
  revalidatePath("/schedule");
  revalidatePath("/schedule/visit-lengths");
  revalidatePath("/my-day");
}

// One job, or every suggestion at once ("job_id:minutes,job_id:minutes").
export async function applyVisitLengths(formData: FormData): Promise<void> {
  const actor = await requireCan("schedule_move");

  const pairs = String(formData.get("jobs") ?? "")
    .split(",")
    .map((pair) => pair.split(":"))
    .filter(([jobId, minutes]) => jobId && minutes)
    .map(([jobId, minutes]) => ({ jobId, minutes: Number(minutes) }));

  let jobs = 0;
  let visits = 0;
  let notSaved = 0;

  for (const pair of pairs) {
    const result = await applyVisitLength(pair.jobId, pair.minutes);

    if (!result.ok) {
      revalidate();
      redirect(`/schedule/visit-lengths?error=${encodeURIComponent(result.error)}`);
    }

    jobs += 1;
    visits += result.visitsUpdated;
    if (!result.savedOnJob) notSaved += 1;

    await recordAuditLog({
      actor,
      action: "update",
      entityType: "job_visit_length",
      entityId: pair.jobId,
      entityLabel: `Visit length set to ${pair.minutes} min`,
      after: { visit_duration_minutes: pair.minutes, future_visits_updated: result.visitsUpdated },
    });
  }

  revalidate();

  const message = `Updated ${jobs} job${jobs === 1 ? "" : "s"} and ${visits} upcoming visit${visits === 1 ? "" : "s"}.${
    notSaved > 0 ? " Run migration 136 so visits added later get the new length too." : ""
  }`;

  redirect(`/schedule/visit-lengths?done=${encodeURIComponent(message)}`);
}
