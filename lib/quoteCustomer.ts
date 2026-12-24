// Makes sure every quote has a customer behind it (Ryan, 2026-12-15:
// Carlie Robinson's quote was typed in as a "new" person, so it had no
// lead and no customer; when she approved it the job couldn't be made,
// and creating the customer by hand afterwards didn't fix the quote).
//
// One rule for every path now:
//   1. A quote for an existing customer just uses that customer.
//   2. A quote for a lead links the lead to a customer (matching an
//      existing one by phone or email, else creating one).
//   3. A quote for someone new first looks for an existing customer with
//      the same phone or email; if there isn't one it records them as a
//      lead (so they show on the Leads page) and creates their customer
//      record right away, the same thing the website quote form does.
// Never throws.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { ensureCustomerForLead, loadAllCustomerContacts } from "@/lib/leadCustomers";
import { normalizeEmail, normalizePhone } from "@/lib/matching";
import { splitName } from "@/lib/personName";
import { parseOneLineAddress } from "@/lib/addressParse";
import { createNativeCustomer } from "@/lib/nativeCustomers";
import { isReferralSource } from "@/lib/referralSource";

export type QuoteRecipient = {
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  // referral_sources value; the new customer gets it from the lead.
  howHeard?: string | null;
};

type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

// An existing customer with the same phone or email, if any.
export async function findCustomerByContact(
  email: string | null,
  phone: string | null
): Promise<string | null> {
  const wantPhone = normalizePhone(phone);
  const wantEmail = normalizeEmail(email);
  if (!wantPhone && !wantEmail) return null;

  const customers = await loadAllCustomerContacts();
  const match = customers.find(
    (c) =>
      (wantPhone && normalizePhone(c.phone) === wantPhone) ||
      (wantEmail && normalizeEmail(c.email) === wantEmail)
  );
  return match?.jobber_client_id ?? null;
}

// Records a person quoted directly (not from the website) as a lead.
export async function createLeadForQuoteRecipient(recipient: QuoteRecipient): Promise<Outcome<string>> {
  const { firstName, lastName } = splitName(recipient.name);
  const address = parseOneLineAddress(recipient.address);
  const howHeard = recipient.howHeard && (await isReferralSource(recipient.howHeard)) ? recipient.howHeard : null;

  const { data, error } = await supabaseServer
    .from("leads")
    .insert({
      first_name: firstName,
      last_name: lastName,
      email: recipient.email,
      phone: recipient.phone,
      address: address.street,
      city: address.city,
      state: address.state,
      zip: address.zip,
      source: "Quote",
      status: "contacted",
      ...(howHeard ? { how_heard: howHeard } : {}),
      notes: "Added automatically when a quote was created for them.",
    })
    .select("id")
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the lead." };
  return { ok: true, value: data.id as string };
}

// For a quote being created: returns the customer and lead to save on it.
export async function resolveCustomerForNewQuote(params: {
  customerId: string | null;
  leadId: string | null;
  recipient: QuoteRecipient;
}): Promise<Outcome<{ customerId: string; leadId: string | null }>> {
  if (params.customerId) return { ok: true, value: { customerId: params.customerId, leadId: params.leadId } };

  let leadId = params.leadId;

  if (!leadId) {
    const existing = await findCustomerByContact(params.recipient.email, params.recipient.phone);
    if (existing) return { ok: true, value: { customerId: existing, leadId: null } };

    const lead = await createLeadForQuoteRecipient(params.recipient);
    if (!lead.ok) return lead;
    leadId = lead.value;
  }

  const linked = await ensureCustomerForLead(leadId);
  if (!linked.ok) return { ok: false, error: linked.error };

  return { ok: true, value: { customerId: linked.clientId, leadId } };
}

// For a quote that's already saved without a customer (older quotes, or
// anything that slipped through): link or create one and save it on the
// quote. Used when the quote is approved and from the quote page.
export async function ensureCustomerForQuote(quote: {
  id: string;
  customer_id: string | null;
  lead_id: string | null;
  recipient_name: string;
  recipient_email: string | null;
  recipient_phone: string | null;
  recipient_address: string | null;
}): Promise<Outcome<string>> {
  if (quote.customer_id) return { ok: true, value: quote.customer_id };

  let clientId: string | null = null;

  if (quote.lead_id) {
    const linked = await ensureCustomerForLead(quote.lead_id);
    if (!linked.ok) return { ok: false, error: linked.error };
    clientId = linked.clientId;
  } else {
    clientId = await findCustomerByContact(quote.recipient_email, quote.recipient_phone);

    if (!clientId) {
      const address = parseOneLineAddress(quote.recipient_address);
      const created = await createNativeCustomer({
        fullName: quote.recipient_name || "Customer",
        email: quote.recipient_email,
        phone: quote.recipient_phone,
        street: address.street,
        city: address.city,
        state: address.state,
        zip: address.zip,
      });
      if (!created.ok) return { ok: false, error: created.error };
      clientId = created.value.clientId;
    }
  }

  const { error } = await supabaseServer.from("quotes").update({ customer_id: clientId }).eq("id", quote.id);
  if (error) return { ok: false, error: error.message };

  return { ok: true, value: clientId };
}
