"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { findReviewers, markReview, saveReviewers, type FoundReview } from "@/lib/reviewActions";

// Tag customers who have already left a review: one at a time by name, or all
// at once by pasting the reviews from Google.
export default function AddReviewers() {
  const router = useRouter();
  const [key, setKey] = useState(0);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<FoundReview[] | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const reset = () => {
    setPasting(false);
    setText("");
    setFound(null);
    setPicked({});
  };
  const known = found?.filter((review) => review.known) ?? [];
  const toMatch = found?.filter((review) => !review.known && review.customers.length > 0) ?? [];
  const withNobody = found?.filter((review) => !review.known && review.customers.length === 0) ?? [];
  const choices = (found ?? []).flatMap(({ reviewer, text }) => (picked[reviewer] ? [{ reviewer, text, clientId: picked[reviewer] }] : []));

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <CustomerTypeahead
          key={key}
          className="min-w-0 flex-1"
          placeholder="Add a customer..."
          inputClassName="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37]"
          onSelect={(customer) =>
            start(async () => {
              const result = await markReview(customer.jobberClientId, "left");
              setError(result.error);
              setKey((current) => current + 1);
              router.refresh();
            })
          }
        />
        <button type="button" onClick={() => (pasting ? reset() : setPasting(true))} className="shrink-0 whitespace-nowrap rounded-lg border border-[#d8d3c6] px-3 text-xs font-bold hover:border-[#d4af37]">
          {pasting ? "Cancel" : "Paste From Google"}
        </button>
      </div>
      {error && <p className="text-xs font-semibold text-red-700">{error}</p>}

      {pasting && !found && (
        <div className="space-y-2">
          <textarea
            aria-label="Google reviews"
            rows={6}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Copy your reviews from Google, or just the names, and paste them here."
            className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37]"
          />
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={() =>
              start(async () => {
                const result = await findReviewers(text);
                setError(result.error);
                if (result.error) return;
                setFound(result.found);
                setPicked(Object.fromEntries(result.found.map((review) => [review.reviewer, review.known ?? (review.exact ? review.customers[0].id : "")])));
              })
            }
            className="rounded-lg bg-[#174734] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#226246] disabled:opacity-60"
          >
            {busy ? "Looking..." : "Find Customers"}
          </button>
        </div>
      )}

      {found && (
        <div className="space-y-2 rounded-xl bg-[#f7f6f1] p-3 text-sm">
          {known.length > 0 && <p className="text-xs text-[#6b705c]">{known.length} already added. Saving keeps what they wrote.</p>}
          {toMatch.map((match) => (
              <label key={match.reviewer} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-bold">{match.reviewer}</span>
                <select
                  value={picked[match.reviewer] ?? ""}
                  onChange={(event) => setPicked((current) => ({ ...current, [match.reviewer]: event.target.value }))}
                  className="w-1/2 min-w-0 rounded-lg border border-[#d9d4c6] bg-white px-2 py-1.5 text-sm"
                >
                  <option value="">Skip</option>
                  {match.customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                      {customer.city ? `, ${customer.city}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          {withNobody.length > 0 && <p className="text-xs text-[#6b705c]">No customer by this name: {withNobody.map((match) => match.reviewer).join(", ")}</p>}
          <button
            type="button"
            disabled={busy || choices.length === 0}
            onClick={() =>
              start(async () => {
                const result = await saveReviewers(choices);
                setError(result.error);
                if (result.error) return;
                reset();
                router.refresh();
              })
            }
            className="rounded-lg bg-[#174734] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#226246] disabled:opacity-60"
          >
            {busy ? "Saving..." : `Save ${choices.length}`}
          </button>
        </div>
      )}
    </div>
  );
}
