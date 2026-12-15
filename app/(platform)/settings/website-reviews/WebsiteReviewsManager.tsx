"use client";

import { useState, useTransition } from "react";
import type { FeaturedReview } from "@/lib/websiteReviews";
import { addFeaturedReview, moveFeaturedReview, removeFeaturedReview } from "./actions";

export default function WebsiteReviewsManager({ reviews }: { reviews: FeaturedReview[] }) {
  const [name, setName] = useState("");
  const [quote, setQuote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ error: string | null }>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else onOk?.();
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-bold text-[#0f172a]">Showing on the website</h2>
        {reviews.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            None picked yet, so the website shows the reviews Google sends automatically.
          </p>
        ) : (
          <ol className="mt-3 space-y-3">
            {reviews.map((review, index) => (
              <li key={review.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0f172a]">
                      {index + 1}. {review.name}
                      {index >= 3 && (
                        <span className="ml-2 text-xs font-semibold text-slate-400">
                          (Reviews page only; the homepage shows the first 3)
                        </span>
                      )}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{review.quote}</p>
                  </div>
                  <div className="flex shrink-0 gap-2 text-xs font-bold">
                    <button
                      type="button"
                      disabled={isPending || index === 0}
                      onClick={() => run(() => moveFeaturedReview(review.id, "up"))}
                      className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-30"
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      disabled={isPending || index === reviews.length - 1}
                      onClick={() => run(() => moveFeaturedReview(review.id, "down"))}
                      className="rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-30"
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => run(() => removeFeaturedReview(review.id))}
                      className="rounded-lg border border-red-200 px-2 py-1 text-red-700 disabled:opacity-30"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-bold text-[#0f172a]">Add a review</h2>
        <p className="mt-1 text-sm text-slate-500">
          Copy a review from your Google listing and paste it here exactly as written.
        </p>
        <input
          type="text"
          value={name}
          maxLength={80}
          placeholder="Reviewer's name, as shown on Google"
          onChange={(e) => setName(e.target.value)}
          className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <textarea
          value={quote}
          maxLength={2000}
          rows={5}
          placeholder="The review"
          onChange={(e) => setQuote(e.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={isPending || !name.trim() || !quote.trim()}
          onClick={() =>
            run(
              () => addFeaturedReview({ name, quote }),
              () => {
                setName("");
                setQuote("");
              }
            )
          }
          className="mt-2 min-h-[44px] rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Add to website"}
        </button>
      </section>

      {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
