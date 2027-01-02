"use server";

// "Call" from My Day: rings the signed-in staff member's own phone from the
// CRM business number, then connects to the customer (who sees the business
// number). The customer's number is looked up fresh from the customer
// record rather than trusted from the browser.
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { userWhoCan } from "@/lib/access";
import { startBridgedCall } from "@/lib/outboundCall";
import { toE164 } from "@/lib/outboundCallLogic";
import { findJobberClientIdByPhone } from "@/lib/customerContacts";
import type { PersonToCall } from "@/lib/peopleToCall";
import { escapeSearchValue, phonePatterns } from "@/lib/searchUtils";
import { canCall } from "@/lib/theirCustomers";
import { selectByIds } from "@/lib/selectByIds";

export async function callCustomerViaBusinessLine(
  jobberClientId: string,
  contactId?: string | null
): Promise<{ error: string | null }> {
  const actor = await getCurrentUser();

  if (!actor || !(await canCall(jobberClientId))) {
    return { error: "Your login can't call this customer." };
  }

  // An additional contact's number is looked up from that contact's own
  // row, and only if it belongs to this customer.
  const { data: customer } = contactId
    ? await supabaseServer
        .from("customer_contacts")
        .select("phone")
        .eq("id", contactId)
        .eq("jobber_client_id", jobberClientId)
        .maybeSingle()
    : await supabaseServer
        .from("customers")
        .select("phone")
        .eq("jobber_client_id", jobberClientId)
        .maybeSingle();

  const customerPhone = toE164(customer?.phone as string | null | undefined);

  if (!customerPhone) {
    return { error: "This customer has no usable phone number on file." };
  }

  const staff = await resolveStaffPhone(actor);

  if ("error" in staff) {
    return { error: staff.error };
  }

  const result = await startBridgedCall({ staffPhone: staff.phone, customerPhone, jobberClientId });

  return { error: result.ok ? null : result.error };
}

// Dial pad / call-back: calls any number, saved customer or not. If the
// number matches a customer the call is logged on their history.
export async function callNumberViaBusinessLine(
  rawNumber: string
): Promise<{ error: string | null }> {
  const actor = await userWhoCan("messages_send");

  if (!actor) {
    return { error: "You must be signed in." };
  }

  const customerPhone = toE164(rawNumber);

  if (!customerPhone) {
    return { error: "Enter a full 10-digit phone number." };
  }

  const staff = await resolveStaffPhone(actor);

  if ("error" in staff) {
    return { error: staff.error };
  }

  const jobberClientId = await findJobberClientIdByPhone(customerPhone).catch(() => null);
  const result = await startBridgedCall({ staffPhone: staff.phone, customerPhone, jobberClientId });

  return { error: result.ok ? null : result.error };
}

// The dial pad's search: customers and their extra contacts who have a
// number, by name or by part of the number.
export async function findPeopleToCall(search: string): Promise<PersonToCall[]> {
  if (!(await userWhoCan("messages_send"))) return [];
  const query = search.trim();
  if (query.length < 2) return [];

  const text = `%${escapeSearchValue(query)}%`;
  const numbers = phonePatterns(query).map((pattern) => `phone.ilike.${pattern}`);
  const [customers, contacts] = await Promise.all([
    supabaseServer
      .from("customers")
      .select("jobber_client_id, full_name, company_name, phone, city")
      .not("jobber_client_id", "is", null)
      .not("phone", "is", null)
      .or([`full_name.ilike.${text}`, `company_name.ilike.${text}`, ...numbers].join(","))
      .order("full_name")
      .limit(8),
    supabaseServer
      .from("customer_contacts")
      .select("id, jobber_client_id, contact_name, label, phone")
      .not("phone", "is", null)
      .or([`contact_name.ilike.${text}`, ...numbers].join(","))
      .order("contact_name")
      .limit(8),
  ]);

  const { rows: owners } = await selectByIds<{ jobber_client_id: string; full_name: string | null; company_name: string | null }>(
    "customers",
    "jobber_client_id, full_name, company_name",
    "jobber_client_id",
    (contacts.data ?? []).map((c) => c.jobber_client_id as string)
  );
  const ownerName = new Map(owners.map((o) => [o.jobber_client_id, o.full_name || o.company_name || "a customer"]));

  return [
    ...(customers.data ?? []).map((c) => ({
      clientId: c.jobber_client_id as string,
      contactId: null,
      name: (c.full_name || c.company_name || "Unnamed customer") as string,
      phone: c.phone as string,
      note: (c.city as string | null) ?? "",
    })),
    ...(contacts.data ?? []).map((c) => ({
      clientId: c.jobber_client_id as string,
      contactId: c.id as string,
      name: (c.contact_name || c.label || "Extra contact") as string,
      phone: c.phone as string,
      note: `for ${ownerName.get(c.jobber_client_id as string) ?? "a customer"}`,
    })),
  ].filter((person) => toE164(person.phone));
}

// The staff member's own cell (Account page). Falls back to the owner's
// alert number for admins who have not saved one yet.
async function resolveStaffPhone(actor: {
  id: string;
  role: string;
}): Promise<{ phone: string } | { error: string }> {
  const { data: userRow, error: userError } = await supabaseServer
    .from("users")
    .select("phone")
    .eq("id", actor.id)
    .maybeSingle();

  let staffPhone = userError ? null : toE164(userRow?.phone as string | null | undefined);

  if (!staffPhone && actor.role === "admin") {
    staffPhone = toE164(process.env.ALERT_PHONE || "+14803314596");
  }

  if (!staffPhone) {
    return { error: "Add your cell number on the Account page first, so the CRM knows which phone to ring." };
  }

  return { phone: staffPhone };
}
