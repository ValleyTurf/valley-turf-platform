export const dynamic = "force-dynamic";
export const revalidate = 0;

import type { ReactNode } from "react";
import { supabaseServer } from "@/lib/supabase-server";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import {
  computeDisplayStatus,
  isQuoteStatus,
  sortTiers,
  sortAddons,
  type QuoteStatus,
  type QuoteTier,
  type QuoteAddon,
} from "@/lib/quotes";
import { findIncludedItems } from "@/lib/serviceIncludedItems";
import { loadQuoteTrust } from "@/lib/quoteTrust";
import { loadQuotePlans } from "@/lib/quotePlans";
import { hasPlans, planLabel } from "@/lib/quotePlansLogic";
import { getBusiness } from "@/lib/business";
import { DECLINE_REASONS } from "@/lib/declineReasons";
import AskQuestion from "./AskQuestion";
import PlanChoices from "./PlanChoices";
import { acceptQuote, acceptQuoteTier, choosePlan, declineQuote, markQuoteViewed, requestQuoteRenewal } from "./actions";
import TrustSection from "./TrustSection";

type PublicQuote = {
  id: string;
  quote_number: number;
  customer_id: string | null;
  recipient_name: string;
  recipient_address: string | null;
  service_category: string | null;
  turf_size_range: string | null;
  description: string;
  price_total: number | string | null;
  pricing_mode: "flat" | "tiered";
  selected_tier_id: string | null;
  status: QuoteStatus;
  expires_at: string | null;
  response_note: string | null;
};

type IncludedItemsQueryRow = {
  service_name: string;
  item: string;
  sort_order: number;
};

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-10 text-[#174734] sm:px-6">
      <div className="mx-auto max-w-xl">
        <p className="text-center text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
          Valley Turf Revival
        </p>
        {children}
      </div>
    </main>
  );
}

export default async function PublicQuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const { token } = await params;
  const { result } = await searchParams;

  const { data, error } = await supabaseServer
    .from("quotes")
    .select(
      "id, quote_number, customer_id, recipient_name, recipient_address, service_category, turf_size_range, description, price_total, pricing_mode, selected_tier_id, status, expires_at, response_note"
    )
    .eq("public_token", token)
    .single();

  if (error || !data || !isQuoteStatus(data.status)) {
    return (
      <Shell>
        <h1 className="mt-4 text-center text-2xl font-bold">
          Quote not found
        </h1>
        <p className="mt-3 text-center text-[#6b705c]">
          This link doesn&apos;t match a quote we have on file. Double-check
          the link, or contact us directly.
        </p>
      </Shell>
    );
  }

  const quote = data as PublicQuote;
  const displayStatus = computeDisplayStatus(quote.status, quote.expires_at);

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

  if (quote.status === "sent" || quote.status === "accepted" || quote.status === "declined") {
    // "sent" (and anything already responded to) is a real, deliverable
    // quote — a customer landing here for the first time counts as a
    // view. Draft quotes don't record a view; the link isn't meant to
    // be live yet.
    await markQuoteViewed(quote.id);
  }

  // Only while there's still a decision to make.
  const trust =
    displayStatus === "sent" || displayStatus === "expired"
      ? await loadQuoteTrust({ customerId: quote.customer_id, address: quote.recipient_address })
      : null;

  const [plans, business] = await Promise.all([loadQuotePlans(quote.id), getBusiness()]);
  const askQuestion = (
    <AskQuestion token={token} asked={result === "asked"} phone={business.phoneDisplay} phoneLink={`+1${business.phoneDigits}`} />
  );
  const offersPlans = hasPlans(plans.prices) && !plans.chosen;
  // So nobody expects the plan price on the first cleaning.
  const firstVisitNote = (
    <p className="mt-1 text-sm text-[#6b705c]">
      {quote.price_total !== null && (
        <>
          Your first visit is <strong className="text-[#174734]">{formatCurrency(quote.price_total)}</strong> whichever you pick.{" "}
        </>
      )}
      Plan prices start with the next visit.
    </p>
  );

  const serviceHeader = [quote.turf_size_range ? `${quote.turf_size_range} Sq Ft` : null, quote.service_category]
    .filter(Boolean)
    .join(" - ");

  return (
    <Shell>
      <h1 className="mt-4 text-center text-3xl font-bold">
        Quote for {quote.recipient_name}
      </h1>
      <p className="mt-1 text-center text-sm text-[#6b705c]">
        Quote #{quote.quote_number}
        {quote.service_category ? ` · ${quote.service_category}` : ""}
      </p>

      <section className="mt-8 rounded-3xl bg-white p-6 shadow sm:p-8">
        {quote.pricing_mode === "flat" && (
          <div className="text-center">
            {(offersPlans || plans.chosen) && (
              <p className="mb-1 text-sm font-bold uppercase tracking-wide text-[#9c7a20]">Your first visit</p>
            )}
            <p className="text-5xl font-bold">{formatCurrency(quote.price_total)}</p>
          </div>
        )}

        {quote.pricing_mode === "flat" && (whatsIncluded.length > 0 || serviceHeader) && (
          <div className="mt-6 border-t border-[#eee9dc] pt-6">
            <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
              What&apos;s Included:
            </p>
            {serviceHeader && (
              <p className="mt-2 font-bold text-[#174734]">{serviceHeader}</p>
            )}
            {whatsIncluded.length > 0 && (
              <ul className="mt-2 space-y-1 text-[#174734]">
                {whatsIncluded.map((item, index) => (
                  <li key={index}>• {item}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {quote.pricing_mode === "flat" && addons.length > 0 && (
          <div className="mt-6 border-t border-[#eee9dc] pt-6">
            <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
              Add-ons
            </p>
            <ul className="mt-2 space-y-1 text-[#174734]">
              {addons.map((addon) => (
                <li key={addon.id} className="flex justify-between gap-4">
                  <span>• {addon.name}</span>
                  <span className="font-semibold">{formatCurrency(addon.price)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p
          className={`whitespace-pre-wrap text-[#174734] ${
            quote.pricing_mode === "flat" ? "mt-6 border-t border-[#eee9dc] pt-6" : ""
          }`}
        >
          {quote.description}
        </p>

        {quote.expires_at && (
          <p className="mt-6 text-sm text-[#6b705c]">
            Valid until {formatDateOnly(quote.expires_at)}.
          </p>
        )}
      </section>

      {quote.pricing_mode === "tiered" && tiers.length > 0 && (
        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          {tiers.map((tier) => {
            const isSelected = quote.selected_tier_id === tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-3xl bg-white p-6 shadow ${
                  tier.is_featured ? "ring-2 ring-[#d4af37]" : ""
                } ${isSelected ? "ring-2 ring-green-600" : ""}`}
              >
                {tier.is_featured && !isSelected && (
                  <p className="text-center text-xs font-bold uppercase tracking-wide text-[#9c7a20]">
                    Most Popular
                  </p>
                )}
                {isSelected && (
                  <p className="text-center text-xs font-bold uppercase tracking-wide text-green-700">
                    Your Selection
                  </p>
                )}
                <p className="mt-1 text-center text-lg font-bold">
                  {tier.name}
                </p>
                <p className="mt-2 text-center text-4xl font-bold">
                  {formatCurrency(tier.price)}
                </p>

                {tier.features.length > 0 && (
                  <ul className="mt-4 space-y-2 text-sm text-[#174734]">
                    {tier.features.map((feature, index) => (
                      <li key={index}>✓ {feature}</li>
                    ))}
                  </ul>
                )}

                {displayStatus === "sent" && (
                  <form
                    action={acceptQuoteTier.bind(null, token, tier.id)}
                    className="mt-6"
                  >
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-[#174734] px-5 py-3 text-center text-sm font-bold text-white transition hover:bg-[#226246]"
                    >
                      Choose {tier.name}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
      )}

      {result === "error" && (
        <p className="mt-4 rounded-xl bg-red-50 p-4 text-center text-sm font-semibold text-red-700">
          That didn&apos;t go through — the quote may have changed since you
          loaded this page. Refresh and try again, or contact us directly.
        </p>
      )}

      {displayStatus === "draft" && (
        <p className="mt-6 rounded-xl bg-amber-50 p-4 text-center text-sm font-semibold text-amber-800">
          This quote isn&apos;t ready to view yet. Please contact us if you
          were sent this link.
        </p>
      )}

      {displayStatus === "expired" && (
        <div className="mt-6 rounded-xl bg-amber-50 p-5 text-center text-amber-800">
          {result === "interested" ? (
            <p className="text-sm font-semibold">
              Thanks! We&apos;ll be in touch with an updated price, usually within one business day.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold">This quote has expired, but we&apos;d still love to help.</p>
              <form action={requestQuoteRenewal.bind(null, token)} className="mt-4">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#174734] px-5 py-4 text-base font-bold text-white transition hover:bg-[#226246]"
                >
                  I&apos;m still interested
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {displayStatus === "accepted" && quote.pricing_mode === "flat" && (
        <p className="mt-6 rounded-xl bg-green-50 p-4 text-center text-sm font-semibold text-green-800">
          You accepted this quote. We&apos;ll be in touch to schedule the
          work.
        </p>
      )}

      {displayStatus === "accepted" && quote.pricing_mode === "tiered" && (
        <p className="mt-6 rounded-xl bg-green-50 p-4 text-center text-sm font-semibold text-green-800">
          You selected{" "}
          {tiers.find((tier) => tier.id === quote.selected_tier_id)?.name ||
            "a pricing option"}
          . We&apos;ll be in touch to schedule the work.
        </p>
      )}

      {displayStatus === "accepted" && plans.chosen && (
        <p className="mt-4 rounded-xl bg-white p-4 text-center text-sm font-semibold shadow">
          {quote.price_total !== null && <span className="block">First visit: {formatCurrency(quote.price_total)}</span>}
          <span className="block">
            After that: {formatCurrency(plans.chosen.price)} a visit
          </span>
          <span className="block">{planLabel(plans.chosen.key)}</span>
          <span className="mt-1 block font-normal text-[#6b705c]">We&apos;ll set the dates with you.</span>
        </p>
      )}

      {displayStatus === "accepted" && offersPlans && (
        <section className="mt-4 rounded-2xl bg-white p-5 text-center shadow">
          <p className="text-lg font-bold">After your first visit</p>
          {firstVisitNote}
          <form action={choosePlan.bind(null, token)}>
            <PlanChoices prices={plans.prices} justThis={false} />
            <button
              type="submit"
              className="mt-3 w-full rounded-xl bg-[#174734] px-5 py-4 text-base font-bold text-white transition hover:bg-[#226246]"
            >
              Add This Plan
            </button>
          </form>
        </section>
      )}

      {displayStatus === "declined" && (
        <div className="mt-6 rounded-xl bg-[#f0eee6] p-4 text-center text-sm font-semibold text-[#6b705c]">
          <p>You declined this quote. Thanks for letting us know.</p>
          <p className="mt-1 font-normal">If anything changes, we&apos;d love to help.</p>
        </div>
      )}

      {displayStatus === "sent" && (
        <div className="mt-6 space-y-4">
          {quote.pricing_mode === "flat" && (
            <form action={acceptQuote.bind(null, token)}>
              {offersPlans && (
                <fieldset className="mb-4 rounded-2xl bg-white p-5 shadow">
                  <legend className="sr-only">After your first visit</legend>
                  <p className="text-lg font-bold">After your first visit</p>
                  {firstVisitNote}
                  <PlanChoices prices={plans.prices} justThis />
                </fieldset>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-[#174734] px-5 py-4 text-center text-base font-bold text-white transition hover:bg-[#226246]"
              >
                Accept Quote
              </button>
            </form>
          )}

          {askQuestion}

          <details className="rounded-xl border border-[#d8d3c6] bg-white p-4">
            <summary className="cursor-pointer text-center text-base font-bold text-[#6b705c]">
              Decline
            </summary>

            <form action={declineQuote.bind(null, token)} className="mt-3 space-y-2">
              <fieldset>
                <legend className="text-sm font-semibold">Mind telling us why? (optional)</legend>
                <div className="mt-2 space-y-1.5">
                  {DECLINE_REASONS.map((reason) => (
                    <label
                      key={reason}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-[#e7e2d5] px-3 py-2.5 text-sm has-[:checked]:border-[#174734] has-[:checked]:bg-[#eef4ee]"
                    >
                      <input type="radio" name="reason" value={reason} className="h-4 w-4 accent-[#174734]" />
                      {reason}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label htmlFor="note" className="sr-only">
                Anything else
              </label>
              <textarea
                id="note"
                name="note"
                rows={2}
                placeholder="Anything else you'd like us to know?"
                className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
              />
              <button
                type="submit"
                className="w-full rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50"
              >
                Decline Quote
              </button>
            </form>
          </details>
        </div>
      )}
      {(displayStatus === "accepted" || displayStatus === "expired" || displayStatus === "declined") && <div className="mt-4">{askQuestion}</div>}
      {trust && <TrustSection trust={trust} />}
    </Shell>
  );
}
