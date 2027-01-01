export const dynamic = "force-dynamic";
export const revalidate = 0;

import PlanPriceFields from "../PlanPriceFields";
import { loadQuotePlans } from "@/lib/quotePlans";
import { planLabel } from "@/lib/quotePlansLogic";
import { loadAllCustomerContacts } from "@/lib/leadCustomers";
import { ArrowLeftIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase-server";
import CopyLinkButton from "@/app/components/CopyLinkButton";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  computeDisplayStatus,
  quoteStatusLabel,
  allowedStatusTransitions,
  canEditQuote,
  isQuoteStatus,
  sortTiers,
  sortAddons,
  type QuoteStatus,
  type QuoteTier,
  type QuoteAddon,
} from "@/lib/quotes";
import { findIncludedItems } from "@/lib/serviceIncludedItems";
import {
  markQuoteStatus,
  deleteDraftQuote,
  retryQuoteJobConversion,
  setQuotePlanPrices,
  linkQuoteToCustomer,
  renewQuote,
  sendQuote,
} from "../actions";

type QuoteDetail = {
  id: string;
  quote_number: number;
  customer_id: string | null;
  lead_id: string | null;
  recipient_name: string;
  recipient_email: string | null;
  recipient_phone: string | null;
  recipient_address: string | null;
  service_category: string | null;
  turf_size_range: string | null;
  description: string;
  price_total: number | string | null;
  pricing_mode: "flat" | "tiered";
  selected_tier_id: string | null;
  status: QuoteStatus;
  expires_at: string | null;
  viewed_at: string | null;
  responded_at: string | null;
  response_note: string | null;
  public_token: string;
  created_by_name: string | null;
  created_at: string;
  jobber_job_id: string | null;
  jobber_job_number: string | null;
  job_creation_error: string | null;
  job_creation_attempted_at: string | null;
};

type IncludedItemsQueryRow = {
  service_name: string;
  item: string;
  sort_order: number;
};

const STATUS_BADGE_CLASSES: Record<QuoteStatus, string> = {
  draft: "bg-[#f0eee6] text-[#6b705c]",
  sent: "bg-blue-50 text-blue-800",
  accepted: "bg-green-50 text-green-800",
  declined: "bg-red-50 text-red-700",
  expired: "bg-amber-50 text-amber-800",
};

const STATUS_BUTTON_LABEL: Record<QuoteStatus, string> = {
  draft: "Reopen as Draft",
  // Distinct from the "Send Quote" button below (Sept 2026), which
  // actually emails/texts the customer — this one only flips the status
  // for a quote handed over some other way (in person, printed).
  sent: "Mark Sent Manually",
  accepted: "Mark Accepted",
  declined: "Mark Declined",
  expired: "Mark Expired",
};

export default async function QuoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string; send_error?: string }>;
}) {
  const { id } = await params;
  const { sent: justSent, send_error: sendError } = await searchParams;

  const { data, error } = await supabaseServer
    .from("quotes")
    .select(
      "id, quote_number, customer_id, lead_id, recipient_name, recipient_email, recipient_phone, recipient_address, service_category, turf_size_range, description, price_total, pricing_mode, selected_tier_id, status, expires_at, viewed_at, responded_at, response_note, public_token, created_by_name, created_at, jobber_job_id, jobber_job_number, job_creation_error, job_creation_attempted_at"
    )
    .eq("id", id)
    .single();

  if (error || !data) {
    notFound();
  }

  const quote = data as QuoteDetail;

  if (!isQuoteStatus(quote.status)) {
    notFound();
  }

  // Only needed when the quote has no customer yet (the "Link to a
  // customer" box below).
  const linkableCustomers = quote.customer_id
    ? []
    : (await loadAllCustomerContacts())
        .map((c) => ({ id: c.jobber_client_id, name: c.full_name?.trim() || c.email || c.phone || "Unnamed" }))
        .sort((a, b) => a.name.localeCompare(b.name));

  let tiers: QuoteTier[] = [];
  if (quote.pricing_mode === "tiered") {
    const { data: tierRows } = await supabaseServer
      .from("quote_tiers")
      .select("id, quote_id, tier_key, name, price, features, is_featured, display_order")
      .eq("quote_id", quote.id);
    tiers = sortTiers((tierRows ?? []) as QuoteTier[]);
  }

  let addons: QuoteAddon[] = [];
  let whatsIncluded: string[] = [];
  if (quote.pricing_mode === "flat") {
    const [{ data: addonRows }, { data: includedRows }] = await Promise.all([
      supabaseServer
        .from("quote_addons")
        .select("id, quote_id, name, price, sort_order")
        .eq("quote_id", quote.id),
      quote.service_category
        ? supabaseServer
            .from("service_included_items")
            .select("service_name, item, sort_order")
            .ilike("service_name", quote.service_category)
        : Promise.resolve({ data: [] as IncludedItemsQueryRow[] }),
    ]);

    addons = sortAddons((addonRows ?? []) as QuoteAddon[]);
    whatsIncluded = findIncludedItems(
      ((includedRows ?? []) as IncludedItemsQueryRow[]).map((row) => ({
        serviceName: row.service_name,
        item: row.item,
        sortOrder: row.sort_order,
      })),
      quote.service_category ?? ""
    );
  }

  const displayStatus = computeDisplayStatus(quote.status, quote.expires_at);

  // On its own so the page still opens before migration 157 is run.
  const { data: renewal } =
    displayStatus === "expired"
      ? await supabaseServer.from("quotes").select("renewal_requested_at").eq("id", quote.id).maybeSingle()
      : { data: null };
  const stillInterestedOn = toPhoenixDateString(renewal?.renewal_requested_at as string | null | undefined);
  const transitions = allowedStatusTransitions(quote.status);
  const shareUrl = `https://go.valleyturfrevival.com/q/${quote.public_token}`;

  const plans = await loadQuotePlans(quote.id);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-3xl">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#9c7a20]">
              Quote #{quote.quote_number}
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              {quote.recipient_name}
            </h1>
            <span
              className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-bold ${STATUS_BADGE_CLASSES[displayStatus]}`}
            >
              {quoteStatusLabel(displayStatus)}
            </span>
          </div>

          <Link
            href="/quotes"
            className="inline-flex items-center gap-1.5 self-start text-sm font-bold text-[#9c7a20] hover:underline"
          >
            <ArrowLeftIcon size={16} /> Leads &amp; Quotes
          </Link>
        </header>

        <section className="mt-4 rounded-2xl bg-white p-4 shadow sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">Price</p>
              {quote.pricing_mode === "tiered" ? (
                <p className="mt-1 text-2xl font-bold">
                  {quote.price_total !== null
                    ? formatCurrency(quote.price_total)
                    : tiers.length > 0
                      ? `${formatCurrency(tiers[0].price)}–${formatCurrency(tiers[tiers.length - 1].price)}`
                      : "—"}
                </p>
              ) : (
                <p className="mt-1 text-2xl font-bold">
                  {formatCurrency(quote.price_total)}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">
                Service Category
              </p>
              <p className="mt-1">
                {quote.service_category || "General"}
                {quote.turf_size_range ? ` · ${quote.turf_size_range} sq ft` : ""}
              </p>
              {plans.chosen && (
                <p className="mt-1 text-sm font-bold text-green-700">
                  Wants: {planLabel(plans.chosen.key)}, {formatCurrency(plans.chosen.price)} a visit
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">Contact</p>
              <p className="mt-1">{quote.recipient_email || "—"}</p>
              <p>{quote.recipient_phone || "—"}</p>
              {quote.customer_id ? (
                <Link
                  href={`/customers/${encodeURIComponent(quote.customer_id)}`}
                  className="mt-1 inline-block text-xs font-semibold text-[#9c7a20] hover:underline"
                >
                  View customer record →
                </Link>
              ) : (
                <form action={linkQuoteToCustomer.bind(null, quote.id)} className="mt-2 space-y-1">
                  <p className="text-xs font-semibold text-amber-700">Not linked to a customer yet</p>
                  <select
                    name="customer_id"
                    required
                    defaultValue=""
                    className="w-full rounded-lg border border-[#d9d4c6] px-2 py-1.5 text-xs"
                  >
                    <option value="" disabled>
                      Pick a customer...
                    </option>
                    {linkableCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#226246]"
                  >
                    Link to customer
                  </button>
                </form>
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">Address</p>
              <p className="mt-1">{quote.recipient_address || "—"}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">Valid Until</p>
              <p className="mt-1">
                {quote.expires_at ? formatDateOnly(quote.expires_at) : "No expiration"}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#9c7a20]">Created</p>
              <p className="mt-1">
                {formatDateOnly(quote.created_at)}
                {quote.created_by_name ? ` by ${quote.created_by_name}` : ""}
              </p>
            </div>
          </div>

          {quote.pricing_mode === "flat" && whatsIncluded.length > 0 && (
            <div className="mt-4 border-t border-[#eee9dc] pt-6">
              <p className="text-xs font-bold text-[#9c7a20]">
                What&apos;s Included
              </p>
              <ul className="mt-2 space-y-1 text-sm text-[#174734]">
                {whatsIncluded.map((item, index) => (
                  <li key={index}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {quote.pricing_mode === "flat" && addons.length > 0 && (
            <div className="mt-4 border-t border-[#eee9dc] pt-6">
              <p className="text-xs font-bold text-[#9c7a20]">Add-ons</p>
              <ul className="mt-2 space-y-1 text-sm text-[#174734]">
                {addons.map((addon) => (
                  <li key={addon.id} className="flex justify-between gap-4">
                    <span>• {addon.name}</span>
                    <span className="font-semibold">
                      {formatCurrency(addon.price)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 border-t border-[#eee9dc] pt-6">
            <p className="text-xs font-bold text-[#9c7a20]">Description</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-[#174734]">
              {quote.description}
            </p>
          </div>

          {quote.pricing_mode === "tiered" && tiers.length > 0 && (
            <div className="mt-4 border-t border-[#eee9dc] pt-6">
              <p className="text-xs font-bold text-[#9c7a20]">
                Pricing Options
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {tiers.map((tier) => {
                  const isSelected = quote.selected_tier_id === tier.id;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-xl border p-4 ${
                        isSelected
                          ? "border-green-600 bg-green-50"
                          : "border-[#e7e2d5]"
                      }`}
                    >
                      <p className="text-sm font-bold text-[#174734]">
                        {tier.name}
                        {tier.is_featured && (
                          <span className="ml-2 rounded-full bg-[#d4af37]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
                            Recommended
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-xl font-bold">
                        {formatCurrency(tier.price)}
                      </p>
                      {tier.features.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs text-[#6b705c]">
                          {tier.features.map((feature, index) => (
                            <li key={index}>• {feature}</li>
                          ))}
                        </ul>
                      )}
                      {isSelected && (
                        <p className="mt-2 text-xs font-bold text-green-700">
                          ✓ Customer selected this option
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(quote.viewed_at || quote.responded_at || quote.response_note) && (
            <div className="mt-4 space-y-1 border-t border-[#eee9dc] pt-6 text-sm text-[#6b705c]">
              {quote.viewed_at && (
                <p>Customer first viewed this on {formatDateOnly(quote.viewed_at)}.</p>
              )}
              {quote.responded_at && (
                <p>Responded on {formatDateOnly(quote.responded_at)}.</p>
              )}
              {quote.response_note && (
                <p className="italic">&ldquo;{quote.response_note}&rdquo;</p>
              )}
            </div>
          )}
        </section>

        {quote.status !== "declined" && !plans.chosen && (
          <form action={setQuotePlanPrices.bind(null, quote.id)} className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold text-[#9c7a20]">Plans on this quote</p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <PlanPriceFields monthly={plans.prices.monthly} full={plans.prices.full} />
              <button
                type="submit"
                className="rounded-lg border border-[#174734] px-4 py-2 text-sm font-bold transition hover:bg-[#174734] hover:text-white"
              >
                Save
              </button>
            </div>
          </form>
        )}

        <section className="mt-4 rounded-2xl bg-white p-5 shadow">
          <p className="text-xs font-bold text-[#9c7a20]">Shareable Link</p>
          <p className="mt-1 break-all text-sm">{shareUrl}</p>
          <div className="mt-3">
            <CopyLinkButton
              url={shareUrl}
              className="rounded-xl border border-[#174734] px-4 py-2 text-sm font-semibold text-[#174734] shadow-sm transition hover:bg-[#174734] hover:text-white"
            />
          </div>
        </section>

        {justSent && quote.status === "sent" && (
          <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">
            Quote created and sent.
          </p>
        )}

        {sendError && quote.status === "draft" && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
            Saved as a draft, but it wasn&apos;t sent: {sendError}
          </p>
        )}

        {quote.status === "draft" && (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold text-[#9c7a20]">Send Quote</p>

            {quote.recipient_email || quote.recipient_phone ? (
              <>
                <p className="mt-1 text-sm text-[#6b705c]">
                  {quote.recipient_email && quote.recipient_phone
                    ? "Choose how to send the quote link."
                    : `Sends the quote link to ${quote.recipient_email || quote.recipient_phone}.`}
                </p>
                {/* Both on file -- Ryan (2026-10-25) wanted a choice
                    instead of this always firing off every channel at
                    once, so this is the only case with more than one
                    button. Email/Text only on file skips straight to a
                    single button bound to the one channel that's
                    possible, same one-click flow as before. */}
                {quote.recipient_email && quote.recipient_phone ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <form action={sendQuote.bind(null, quote.id, "email")}>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                      >
                        Send by Email
                      </button>
                    </form>
                    <form action={sendQuote.bind(null, quote.id, "text")}>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                      >
                        Send by Text
                      </button>
                    </form>
                    <form action={sendQuote.bind(null, quote.id, "both")}>
                      <button
                        type="submit"
                        className="rounded-xl border border-[#174734] px-5 py-3 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white"
                      >
                        Send Both
                      </button>
                    </form>
                  </div>
                ) : (
                  <form
                    action={sendQuote.bind(
                      null,
                      quote.id,
                      quote.recipient_email ? "email" : "text",
                    )}
                    className="mt-3"
                  >
                    <button
                      type="submit"
                      className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                    >
                      Send Quote
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-[#6b705c]">
                Add an email or phone number to this quote to send it directly.
              </p>
            )}
          </section>
        )}

        {displayStatus === "expired" && (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold text-[#9c7a20]">Renew for 30 Days</p>
            {stillInterestedOn && (
              <p className="mt-2 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">
                {quote.recipient_name} said they&apos;re still interested on {formatDateOnly(stillInterestedOn)}.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {quote.recipient_phone && (
                <form action={renewQuote.bind(null, quote.id, "text")}>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                  >
                    Renew &amp; Text
                  </button>
                </form>
              )}
              {quote.recipient_email && (
                <form action={renewQuote.bind(null, quote.id, "email")}>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                  >
                    Renew &amp; Email
                  </button>
                </form>
              )}
              <form action={renewQuote.bind(null, quote.id, null)}>
                <button
                  type="submit"
                  className="rounded-xl border border-[#174734] px-5 py-3 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white"
                >
                  Renew Only
                </button>
              </form>
            </div>
          </section>
        )}

        {quote.status === "accepted" && (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold text-[#9c7a20]">Job</p>

            {quote.jobber_job_id ? (
              <div className="mt-2 rounded-xl bg-green-50 p-4 text-sm text-green-800">
                <p className="font-bold">
                  Job {quote.jobber_job_number ? `#${quote.jobber_job_number}` : ""} created
                </p>
                {quote.job_creation_attempted_at && (
                  <p className="mt-1 text-green-700">
                    {formatDateOnly(quote.job_creation_attempted_at)}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-bold">
                  {quote.job_creation_error
                    ? "Job creation failed"
                    : "Job hasn't been created yet"}
                </p>
                {quote.job_creation_error && (
                  <p className="mt-1 text-amber-700">{quote.job_creation_error}</p>
                )}
                <form
                  action={retryQuoteJobConversion.bind(null, quote.id)}
                  className="mt-3"
                >
                  <button
                    type="submit"
                    className="rounded-lg bg-[#174734] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#226246]"
                  >
                    {quote.job_creation_error ? "Retry" : "Create Job"}
                  </button>
                </form>
              </div>
            )}
          </section>
        )}

        {(transitions.length > 0 || canEditQuote(quote.status)) && (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold text-[#9c7a20]">Update Status</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {transitions.map((nextStatus) => (
                <form
                  key={nextStatus}
                  action={markQuoteStatus.bind(null, quote.id, nextStatus)}
                >
                  <button
                    type="submit"
                    className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
                  >
                    {STATUS_BUTTON_LABEL[nextStatus]}
                  </button>
                </form>
              ))}

              {canEditQuote(quote.status) && (
                <form action={deleteDraftQuote.bind(null, quote.id)}>
                  <ConfirmSubmitButton
                    confirmMessage="Delete this draft quote? This can't be undone."
                    className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50"
                  >
                    Delete Draft
                  </ConfirmSubmitButton>
                </form>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
