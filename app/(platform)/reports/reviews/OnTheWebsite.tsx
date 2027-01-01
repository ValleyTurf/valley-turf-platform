"use client";

// Which Google reviews the website shows, and in what order (migration 142).
// With none picked, the website shows the few Google sends on its own.
import { useState, useTransition } from "react";
import { PlusIcon } from "@/app/components/icons";
import { buttonClass } from "@/app/components/ui";
import type { FeaturedReview } from "@/lib/websiteReviews";
import { addFeaturedReview, moveFeaturedReview, removeFeaturedReview } from "./websiteActions";

const ON_HOMEPAGE = 3;
const FIELD =
  "w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default function OnTheWebsite({ reviews }: { reviews: FeaturedReview[] }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, go] = useTransition();

  const run = (action: () => Promise<{ error: string | null }>, onDone?: () => void) => {
    setError(null);
    go(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else onDone?.();
    });
  };

  return (
    <div className="text-sm">
      {reviews.length === 0 && <p className="pt-3 text-[#6b705c]">None picked, so the website shows the ones Google sends.</p>}
      <ol className="divide-y divide-[#eee9dc]">
        {reviews.map((review, index) => (
          <li key={review.id} className="grid gap-x-5 gap-y-1.5 py-3 lg:grid-cols-[190px_minmax(0,1fr)_auto]">
            <p className="font-bold">
              {index + 1}. {review.name}
              {index < ON_HOMEPAGE && <span className="block text-xs font-normal text-[#6b705c]">On the homepage</span>}
            </p>
            <details className="group/quote min-w-0 text-[#4c5244]">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="line-clamp-2 whitespace-pre-line group-open/quote:line-clamp-none">{review.quote}</span>
              </summary>
            </details>
            <div className="flex items-start gap-1.5">
              <button
                type="button"
                disabled={busy || index === 0}
                onClick={() => run(() => moveFeaturedReview(review.id, "up"))}
                className={buttonClass("secondary", "sm")}
              >
                Up
              </button>
              <button
                type="button"
                disabled={busy || index === reviews.length - 1}
                onClick={() => run(() => moveFeaturedReview(review.id, "down"))}
                className={buttonClass("secondary", "sm")}
              >
                Down
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => window.confirm(`Take ${review.name}'s review off the website?`) && run(() => removeFeaturedReview(review.id))}
                className={`${buttonClass("secondary", "sm")} text-red-700`}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ol>
      {error && <p className="mb-2 font-semibold text-red-700">{error}</p>}

      {adding ? (
        <form
          className="mt-2 max-w-2xl space-y-2 rounded-xl border border-[#d4af37] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            run(
              () => addFeaturedReview({ name: String(form.get("name") ?? ""), quote: String(form.get("quote") ?? "") }),
              () => setAdding(false),
            );
          }}
        >
          <input name="name" required maxLength={80} placeholder="Name, as shown on Google" aria-label="Name" className={FIELD} />
          <textarea
            name="quote"
            required
            maxLength={2000}
            rows={4}
            placeholder="The review, exactly as written"
            aria-label="Review"
            className={FIELD}
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={buttonClass("primary", "sm")}>
              {busy ? "Saving..." : "Add to Website"}
            </button>
            <button type="button" onClick={() => setAdding(false)} className={buttonClass("ghost", "sm")}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={`${buttonClass("primary", "sm")} mt-2`}>
          <PlusIcon size={14} /> Add a Review
        </button>
      )}
    </div>
  );
}
