"use server";

// Server Action backing the public /request-quote form — the site's own
// quote-request intake, built to replace the Jobber-embedded form as the
// thing customers actually submit (see 050_add_lead_form_fields.sql for
// the full "why" on this). No auth check: this route is public (see
// proxy.ts PUBLIC_PATHS), same trust model as /q/[token] and /pay/[token].
import { after } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { validateAddress } from "@/lib/addressValidation";
import { splitName } from "@/lib/personName";
import { ensureCustomerForLead } from "@/lib/leadCustomers";
import { sendNewLeadAlerts } from "@/lib/notifications";
import { sendLeadAcknowledgement } from "@/lib/leadAck";
import { cleanHowHeard } from "@/lib/howHeardOptions";
import { clearQuoteDraft } from "@/lib/quoteDrafts";
import { looksLikeSpam } from "@/lib/spamLogic";
import { channelFromAttribution, sanitizeAttribution } from "@/lib/leadAttributionLogic";

export type SubmitQuoteRequestInput = {
  // This form's unfinished copy (quote_drafts), removed once it's sent.
  draftId?: string;
  fullName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  turfSizeRange: string;
  notes: string;
  photoPaths: string[];
  smsConsent: boolean;
  howHeard?: string;
  // A box people never see (lib/spamLogic.ts).
  trap?: string;
  // Where the visitor came from, recorded by the site (lib/attributionCookie.ts).
  attribution?: unknown;
};

export type SubmitQuoteRequestResult =
  | { ok: true }
  | { ok: false; error: string };

export async function submitQuoteRequest(
  input: SubmitQuoteRequestInput
): Promise<SubmitQuoteRequestResult> {
  const fullName = input.fullName?.trim();
  const phone = input.phone?.trim();
  const street = input.street?.trim();
  const city = input.city?.trim();
  const zip = input.zip?.trim();
  const state = input.state?.trim() || "AZ";

  const turfSizeRange = input.turfSizeRange?.trim() || null;

  if (!fullName || !phone || !street || !city || !zip || !turfSizeRange) {
    return {
      ok: false,
      error:
        "Name, phone, service address, and approximate square footage are required.",
    };
  }

  // SMS consent is optional, not a condition of submitting the request --
  // Twilio's A2P 10DLC review (error 30923) rejected an earlier version of
  // this flow specifically because checking the box was required to get a
  // quote. The checkbox's real value is recorded below either way; it just
  // never blocks the submission.
  const email = input.email?.trim() || null;
  const notes = input.notes?.trim() || null;
  const photoPaths = Array.isArray(input.photoPaths) ? input.photoPaths : [];

  const { firstName, lastName } = splitName(fullName);

  // Kept on Leads as Lost in case it was a real person, but it never
  // becomes a customer and nobody gets alerted. The bot is told it worked.
  if (looksLikeSpam({ name: fullName, email, street, city, zip, trap: input.trap })) {
    const { error } = await supabaseServer.from("leads").insert({
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      address: street,
      city,
      state,
      zip,
      source: "Website Form",
      notes: ["Looks like a bot sign-up.", notes].filter(Boolean).join(" "),
      status: "Lost",
      turf_size_range: turfSizeRange,
      photo_paths: photoPaths,
    });
    if (error) console.error("Couldn't save a suspected bot sign-up:", error.message);
    after(() => clearQuoteDraft(input.draftId));
    return { ok: true };
  }

  // Fails soft (null) if GOOGLE_ADDRESS_VALIDATION_API_KEY isn't
  // configured — same as app/api/leads/route.ts.
  const validation = await validateAddress({
    addressLine: street,
    city,
    state,
    zip,
  });

  const leadRow = {
    first_name: firstName,
    last_name: lastName,
    email,
    phone,
    address: street,
    city,
    state,
    zip,
    source: "Website Form",
    notes,
    status: "New",
    turf_size_range: turfSizeRange,
    photo_paths: photoPaths,
    sms_consent: input.smsConsent,
    sms_consent_at: input.smsConsent ? new Date().toISOString() : null,
    address_validation_status: validation?.status ?? null,
    address_validated_at: validation ? new Date().toISOString() : null,
    address_formatted: validation?.formattedAddress ?? null,
    address_lat: validation?.latitude ?? null,
    address_lng: validation?.longitude ?? null,
  };

  const howHeard = cleanHowHeard(input.howHeard);
  const attribution = sanitizeAttribution(input.attribution);
  const autoChannel = channelFromAttribution(attribution);
  const tracking = attribution ? { attribution, auto_channel: autoChannel } : {};

  let { data: insertedLead, error: insertError } = await supabaseServer
    .from("leads")
    .insert({ ...leadRow, ...(howHeard ? { how_heard: howHeard } : {}), ...tracking } as typeof leadRow)
    .select("id")
    .single();

  // A lead is never worth losing over the optional extras (the "how did
  // you hear" answer, or where they came from) if a migration (128, 138)
  // hasn't been run yet: save it with less.
  if ((insertError || !insertedLead) && attribution) {
    ({ data: insertedLead, error: insertError } = await supabaseServer
      .from("leads")
      .insert({ ...leadRow, ...(howHeard ? { how_heard: howHeard } : {}) } as typeof leadRow)
      .select("id")
      .single());
  }

  if ((insertError || !insertedLead) && howHeard) {
    ({ data: insertedLead, error: insertError } = await supabaseServer
      .from("leads")
      .insert(leadRow)
      .select("id")
      .single());
  }

  if (insertError || !insertedLead) {
    console.error("submitQuoteRequest: lead insert failed", insertError?.message);
    return {
      ok: false,
      error: "Something went wrong saving your request. Please call or text us instead.",
    };
  }

  // Ryan (2026-09-22): this form's leads were never wired to the same
  // new-lead alert app/api/scan-leads/route.ts sends for a QR scan --
  // not a regression, just a gap from before this form existed. Scheduled
  // to run after the response is sent, same reasoning as scan-leads: the
  // customer's "thanks, we'll be in touch" confirmation shouldn't wait on
  // email/SMS delivery.
  after(() =>
    sendNewLeadAlerts({
      name: fullName,
      phone,
      email,
      source: "Website Form",
      campaignName: null,
      leadId: insertedLead.id,
    })
  );

  // Best-effort: turn this lead into a real customer record right away
  // (links an existing customer if the phone/email already matches, and
  // retries once -- a transient database hiccup used to leave the lead
  // with no customer at all). Never blocks the submission the customer
  // sees; the Leads page has an "Add as Customer" button for any lead
  // that still ends up unlinked.
  let customerResult = await ensureCustomerForLead(insertedLead.id);
  if (!customerResult.ok) {
    customerResult = await ensureCustomerForLead(insertedLead.id);
  }
  if (!customerResult.ok) {
    console.error(
      "submitQuoteRequest: customer creation failed:",
      customerResult.error
    );
  }

  after(() => clearQuoteDraft(input.draftId));

  // Instant "we got your request" text and email to the customer, after
  // the response so the form is not held up (lib/leadAck.ts). Runs after
  // the customer is linked above so the messages land on their thread.
  after(() => sendLeadAcknowledgement(insertedLead.id));

  return { ok: true };
}
