"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { userWhoCan } from "@/lib/access";
import { rangeForSqFt } from "@/lib/turfMeasureLogic";

export type SaveMeasurementResult = { error: string | null; range?: string };

// Saves a measured size to a lead (leads.measured_sqft + its size range) or
// to a customer (customers.turf_size_sqft + range). The range is what the
// quote price lookup uses, so a quote started afterwards picks it up.
export async function saveMeasurement(params: {
  leadId?: string | null;
  customerId?: string | null;
  sqft: number;
}): Promise<SaveMeasurementResult> {
  const user = await userWhoCan("quotes_edit");
  if (!user) return { error: "You are signed out. Sign in again." };

  const sqft = Math.round(params.sqft);
  if (!Number.isFinite(sqft) || sqft <= 0) return { error: "Outline the turf first." };

  const range = rangeForSqFt(sqft);

  if (params.leadId) {
    const { error } = await supabaseServer
      .from("leads")
      .update({ measured_sqft: sqft, measured_at: new Date().toISOString(), turf_size_range: range })
      .eq("id", params.leadId);

    if (error) return { error: `Could not save: ${error.message}` };

    revalidatePath(`/leads/${params.leadId}`);
    revalidatePath("/leads");
    revalidatePath("/quotes");
    return { error: null, range };
  }

  if (params.customerId) {
    const { error } = await supabaseServer
      .from("customers")
      .update({ turf_size_sqft: sqft, turf_size_range: range })
      .eq("jobber_client_id", params.customerId);

    if (error) return { error: `Could not save: ${error.message}` };

    revalidatePath(`/customers/${encodeURIComponent(params.customerId)}`);
    return { error: null, range };
  }

  return { error: "Open this page from a lead or customer to save." };
}
