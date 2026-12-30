"use client";

import { isOneTime } from "@/lib/quotePlansLogic";
import PlanPriceFields from "../PlanPriceFields";
import { useActionState, useMemo, useState } from "react";
import { createQuote } from "../actions";
import { initialActionState } from "../actionState";
import QuoteRecipientPicker, {
  type PickerCustomer,
  type PickerLead,
} from "../QuoteRecipientPicker";
import {
  TURF_SIZE_RANGES,
  findPrice,
  distinctServiceNames,
  type ServicePriceRow,
} from "@/lib/servicePricing";
import { TIER_KEYS, DEFAULT_TIER_NAMES, type TierKey } from "@/lib/quotes";

export default function NewQuoteForm({
  customers,
  leads,
  initialLead,
  defaultExpiresAt,
  servicePrices,
}: {
  customers: PickerCustomer[];
  leads: PickerLead[];
  initialLead?: PickerLead | null;
  defaultExpiresAt: string;
  servicePrices: ServicePriceRow[];
}) {
  const [state, formAction, isPending] = useActionState(
    createQuote,
    initialActionState
  );

  const [turfSizeRange, setTurfSizeRange] = useState("");
  const [serviceCategory, setServiceCategory] = useState("");
  const [priceTotal, setPriceTotal] = useState("");
  const [pricingMode, setPricingMode] = useState<"flat" | "tiered">("flat");
  const [featuredTier, setFeaturedTier] = useState<TierKey>("better");

  const serviceNames = useMemo(
    () => distinctServiceNames(servicePrices),
    [servicePrices]
  );

  const suggestedPrice = useMemo(
    () => findPrice(servicePrices, serviceCategory, turfSizeRange),
    [servicePrices, serviceCategory, turfSizeRange]
  );

  return (
    <form action={formAction} className="mt-4 space-y-6">
      <QuoteRecipientPicker
        customers={customers}
        leads={leads}
        initialLead={initialLead}
        onTurfSizeChange={(range) => setTurfSizeRange(range ?? "")}
      />

      <div>
        <label
          htmlFor="turf_size_range"
          className="block text-xs font-bold text-[#9c7a20]"
        >
          Turf Size
        </label>
        <select
          id="turf_size_range"
          name="turf_size_range"
          value={turfSizeRange}
          onChange={(event) => setTurfSizeRange(event.target.value)}
          className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 sm:w-64"
        >
          <option value="">Unknown / not applicable</option>
          {TURF_SIZE_RANGES.map((range) => (
            <option key={range} value={range}>
              {range} sq ft
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-[#6b705c]">
          Filled in from the customer or lead when known. Sets the suggested price.
        </p>
      </div>

      <div>
        <label
          htmlFor="service_category"
          className="block text-xs font-bold text-[#9c7a20]"
        >
          Service Category
        </label>
        <input
          id="service_category"
          name="service_category"
          type="text"
          list="service-name-options"
          value={serviceCategory}
          onChange={(event) => setServiceCategory(event.target.value)}
          placeholder="e.g. Turf Installation"
          className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20 sm:w-64"
        />
        <datalist id="service-name-options">
          {serviceNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>

      <div>
        <input type="hidden" name="pricing_mode" value={pricingMode} />
        <p className="text-xs font-bold text-[#9c7a20]">Pricing</p>
        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={() => setPricingMode("flat")}
            className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
              pricingMode === "flat"
                ? "bg-[#174734] text-white"
                : "border border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
            }`}
          >
            One Price
          </button>
          <button
            type="button"
            onClick={() => setPricingMode("tiered")}
            className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
              pricingMode === "tiered"
                ? "bg-[#174734] text-white"
                : "border border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
            }`}
          >
            Good / Better / Best
          </button>
        </div>
      </div>

      {pricingMode === "flat" ? (
        <div className="sm:w-64">
          <label htmlFor="price_total" className="text-xs font-bold text-[#9c7a20]">
            Price
          </label>
          <input
            id="price_total"
            name="price_total"
            type="number"
            min="0"
            step="0.01"
            required
            value={priceTotal}
            onChange={(event) => setPriceTotal(event.target.value)}
            placeholder="0.00"
            className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
          />
          {suggestedPrice !== null && (
            <button
              type="button"
              onClick={() => setPriceTotal(String(suggestedPrice))}
              className="mt-1 text-xs font-bold text-[#174734] hover:underline"
            >
              Use suggested price — ${suggestedPrice.toFixed(2)}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-[#6b705c]">
            Leave a tier&apos;s price blank to leave it out (e.g. skip
            &quot;Better&quot; to send just two options). One feature per
            line. Pick which tier to highlight as the recommended option.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {TIER_KEYS.map((key) => (
              <div
                key={key}
                className="rounded-xl border border-[#d9d4c6] p-4"
              >
                <label
                  htmlFor={`tier_${key}_name`}
                  className="text-xs font-bold text-[#9c7a20]"
                >
                  Tier Name
                </label>
                <input
                  id={`tier_${key}_name`}
                  name={`tier_${key}_name`}
                  type="text"
                  defaultValue={DEFAULT_TIER_NAMES[key]}
                  className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                />

                <label
                  htmlFor={`tier_${key}_price`}
                  className="mt-3 block text-xs font-bold text-[#9c7a20]"
                >
                  Price
                </label>
                <input
                  id={`tier_${key}_price`}
                  name={`tier_${key}_price`}
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                />

                <label
                  htmlFor={`tier_${key}_features`}
                  className="mt-3 block text-xs font-bold text-[#9c7a20]"
                >
                  What&apos;s Included
                </label>
                <textarea
                  id={`tier_${key}_features`}
                  name={`tier_${key}_features`}
                  rows={4}
                  placeholder={"One item per line"}
                  className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                />

                <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#174734]">
                  <input
                    type="radio"
                    name="featured_tier"
                    value={key}
                    checked={featuredTier === key}
                    onChange={() => setFeaturedTier(key)}
                    className="h-4 w-4"
                  />
                  Highlight as recommended
                </label>
              </div>
            ))}
          </div>
        </div>
      )}

      {isOneTime(serviceCategory) && (
        <div>
          <p className="text-xs font-bold text-[#9c7a20]">Plans they can add</p>
          <p className="mt-1 text-xs text-[#6b705c]">Leave one blank to leave it off. They pick how often for full cleaning.</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <PlanPriceFields
              monthly={null}
              full={null}
              monthlyHint={findPrice(servicePrices, "Monthly Maintenance", turfSizeRange)}
            />
          </div>
        </div>
      )}

      <div>
        <label htmlFor="description" className="text-xs font-bold text-[#9c7a20]">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          required
          rows={4}
          placeholder="What's being quoted — scope of work, materials, timeline, whatever the customer needs to see."
          className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
        />
      </div>

      <div className="sm:w-64">
        <label htmlFor="expires_at" className="text-xs font-bold text-[#9c7a20]">
          Valid Until
        </label>
        <input
          id="expires_at"
          name="expires_at"
          type="date"
          defaultValue={defaultExpiresAt}
          className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
        />
        <p className="mt-1 text-xs text-[#6b705c]">
          Optional — leave blank for a quote with no expiration.
        </p>
      </div>

      {state.error && (
        <p className="text-sm font-semibold text-red-600">{state.error}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          name="intent"
          value="send"
          disabled={isPending}
          className="rounded-xl bg-[#174734] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
        >
          {isPending ? "Working…" : "Create & Send"}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-[#6b705c]">
          by
          <select
            name="send_channel"
            defaultValue="text"
            className="rounded-lg border border-[#d9d4c6] bg-white px-2 py-2 text-sm text-[#174734]"
          >
            <option value="text">Text</option>
            <option value="email">Email</option>
            <option value="both">Text and email</option>
          </select>
        </label>
        <button
          type="submit"
          name="intent"
          value="draft"
          disabled={isPending}
          className="rounded-xl border border-[#174734] px-5 py-3 text-sm font-bold text-[#174734] transition hover:bg-[#f7f6f1] disabled:opacity-60"
        >
          Save as Draft
        </button>
      </div>
    </form>
  );
}
