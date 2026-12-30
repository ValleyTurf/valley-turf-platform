"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { createNativeJob, type RecurrenceFrequency } from "@/lib/nativeJobs";
import { createNativeCustomer } from "@/lib/nativeCustomers";
import { isReferralSource } from "@/lib/referralSource";
import type { ActionState } from "./actionState";

function cleanText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function cleanPrice(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// Roadmap item 18 (native multi-line-item jobs) -- only present when
// NewJobForm.tsx's "+ Add a line item" was actually used; the plain
// single-price case submits via the ordinary "price" field above
// instead, unchanged.
function cleanLineItems(
  value: FormDataEntryValue | null
): { name: string; unitPrice: number; quantity: number }[] | null {
  if (typeof value !== "string" || value.trim() === "") return null;

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;

    return parsed
      .map((item) => ({
        name: typeof item?.name === "string" ? item.name.trim() : "",
        unitPrice:
          typeof item?.unitPrice === "number" && Number.isFinite(item.unitPrice)
            ? item.unitPrice
            : 0,
        quantity: 1,
      }))
      .filter((item) => item.name.length > 0);
  } catch {
    return null;
  }
}

const RECURRENCE_VALUES: RecurrenceFrequency[] = [
  "weekly",
  "biweekly",
  "bimonthly",
  "monthly",
  "quarterly",
  "triannual",
  "semiannual",
  "annual",
];

function isRecurrenceFrequency(
  value: string | null
): value is RecurrenceFrequency {
  return (
    value !== null &&
    (RECURRENCE_VALUES as string[]).includes(value)
  );
}

// Tier 2 (Jobber Independence Roadmap) — creates the job natively,
// straight into this app's own jobber_jobs/jobber_visits tables (see
// lib/nativeJobs.ts's createNativeJob). No Jobber round-trip, no waiting
// on a sync/webhook for the job to become visible, and no dependency on
// the customer already having a Jobber property (this used to require
// one via fetchExistingPropertyId — native jobs don't need a property at
// all, since the customer's address already lives in the customers
// table). Confirmed with Ryan (2026-09-02): crews use this app
// exclusively, not Jobber's own mobile app/calendar, so a job existing
// only here is not a gap for anyone's day-to-day workflow.
export async function createJob(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "You must be signed in to create a job." };
  }

  // AddJobModal.tsx (Schedule and Customer pages' "Add Job" popup) can
  // submit a brand-new customer inline instead of picking an existing
  // one -- customer_mode is absent/"existing" for every other caller
  // (this form's own NewJobForm.tsx included), so that path is
  // completely unchanged below this block.
  const customerMode = cleanText(formData.get("customer_mode"));
  let clientId = cleanText(formData.get("customer_id"));
  let customerName = cleanText(formData.get("customer_name"));

  if (customerMode === "new") {
    const newFullName = cleanText(formData.get("new_full_name"));

    if (!newFullName) {
      return { error: "Enter the new customer's name." };
    }

    const pickedSource = cleanText(formData.get("new_referral_source"));
    const referralSource = (await isReferralSource(pickedSource)) ? pickedSource : null;

    const customerResult = await createNativeCustomer({
      fullName: newFullName,
      email: cleanText(formData.get("new_email")),
      phone: cleanText(formData.get("new_phone")),
      street: cleanText(formData.get("new_street")),
      city: cleanText(formData.get("new_city")),
      state: cleanText(formData.get("new_state")),
      zip: cleanText(formData.get("new_zip")),
      referralSource,
    });

    if (!customerResult.ok) {
      return { error: `Couldn't create the customer: ${customerResult.error}` };
    }

    clientId = customerResult.value.clientId;
    customerName = newFullName;

    await recordAuditLog({
      actor,
      action: "create",
      entityType: "customer",
      entityId: clientId,
      entityLabel: newFullName,
      after: {
        jobber_client_id: clientId,
        full_name: newFullName,
        email: cleanText(formData.get("new_email")),
        phone: cleanText(formData.get("new_phone")),
        address_line_1: cleanText(formData.get("new_street")),
        city: cleanText(formData.get("new_city")),
        state: cleanText(formData.get("new_state")),
        postal_code: cleanText(formData.get("new_zip")),
        referral_source: referralSource,
      },
    });
  }

  const title = cleanText(formData.get("title"));
  const instructions = cleanText(formData.get("instructions"));
  const price = cleanPrice(formData.get("price"));
  const lineItems = cleanLineItems(formData.get("line_items"));
  const startDate = cleanText(formData.get("start_date"));
  const frequencyRaw = cleanText(formData.get("frequency"));

  if (!clientId) {
    return { error: "Pick a customer for this job." };
  }

  if (!title) {
    return { error: "Enter a job title." };
  }

  const isRecurring = frequencyRaw !== null && frequencyRaw !== "one_time";

  if (isRecurring && !isRecurrenceFrequency(frequencyRaw)) {
    return { error: "Pick a valid recurring frequency." };
  }

  if (isRecurring && !startDate) {
    return { error: "A start date is required for a recurring job." };
  }

  const jobResult = await createNativeJob({
    jobberClientId: clientId,
    customerName: customerName,
    title,
    instructions,
    price,
    lineItems,
    startDate,
    recurrence: isRecurring && isRecurrenceFrequency(frequencyRaw)
      ? frequencyRaw
      : null,
  });

  if (!jobResult.ok) {
    return { error: `Couldn't create the job: ${jobResult.error}` };
  }

  await recordAuditLog({
    actor,
    action: "create",
    entityType: "job",
    entityId: jobResult.value.jobId,
    entityLabel: `${title}${customerName ? ` for ${customerName}` : ""}`,
    after: {
      jobber_job_id: jobResult.value.jobId,
      jobber_job_number: jobResult.value.jobNumber,
      customer_id: clientId,
      title,
      instructions,
      price,
      line_items: lineItems,
      start_date: startDate,
      frequency: isRecurring ? frequencyRaw : "one_time",
    },
  });

  revalidatePath("/jobs/new");
  redirect(`/customers/${encodeURIComponent(clientId)}`);
}
