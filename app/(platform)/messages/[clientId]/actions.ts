"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";

export async function updateServiceRequestStatus(
  requestId: string,
  jobberClientId: string,
  formData: FormData
): Promise<void> {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("Sign-in required.");
  }

  const rawStatus = formData.get("status");
  const status = typeof rawStatus === "string" ? rawStatus : "";
  const allowedStatuses = ["new", "in_progress", "resolved"];

  if (!allowedStatuses.includes(status)) {
    return;
  }

  const { error } = await supabaseServer
    .from("portal_service_requests")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", requestId);

  if (error) {
    throw new Error(`Unable to update request status: ${error.message}`);
  }

  revalidatePath("/messages", "layout");
}
