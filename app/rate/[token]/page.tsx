export const dynamic = "force-dynamic";
export const revalidate = 0;

// Public, unauthenticated post-visit rating page -- the link a star
// click in the invoice email lands on (lib/notifications.ts's
// sendInvoiceEmail reviewBlock), reusing the invoice's own public_token
// (lib/invoiceRatings.ts) the same way /pay/[token] does. Mirrors
// app/pay/[token]/page.tsx's shape and trust model (unguessable token,
// no session/cookie check).
//
// Deliberately a two-step flow: the email's star links only pick a
// score via ?score=N (a plain GET, no side effects yet); this page then
// shows a Confirm button, and only THAT submit (app/rate/[token]/
// actions.ts's submitRating) actually records anything. See
// lib/invoiceRatings.ts's comment on submitInvoiceRating for why.
import { firstNameToUse } from "@/lib/greeting";
import type { ReactNode } from "react";
import { alreadyReviewed, getInvoiceForRating } from "@/lib/invoiceRatings";
import { reviewLink } from "@/lib/reviewAsks";
import { submitRating } from "./actions";

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-10 text-[#174734] sm:px-6">
      <div className="mx-auto max-w-xl text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
          Valley Turf Revival
        </p>
        {children}
      </div>
    </main>
  );
}

const STAR_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "OK",
  4: "Good",
  5: "Great",
};

const ERROR_MESSAGES: Record<string, string> = {
  not_found: "This link doesn't match an invoice we have on file.",
  invalid_score: "That rating wasn't valid -- please pick a star rating below.",
};

// One row of stars, filled up to the one picked.
function StarLinks({ token, selected = 0, via }: { token: string; selected?: number; via: string }) {
  return (
    <div className="mt-6 flex justify-center">
      {[1, 2, 3, 4, 5].map((n) => (
        <a
          key={n}
          href={`/rate/${token}?score=${n}${via}`}
          aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
          aria-current={n === selected ? "true" : undefined}
          className="flex w-[60px] flex-col items-center"
        >
          <span aria-hidden className="text-[46px] leading-[56px] text-[#e8a721]">
            {n <= selected ? "\u2605" : "\u2606"}
          </span>
          <span className="text-xs text-[#6b705c]">{n === 1 ? "Poor" : n === 5 ? "Great" : ""}</span>
        </a>
      ))}
    </div>
  );
}

export default async function RateInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ score?: string; done?: string; error?: string; via?: string }>;
}) {
  const { token } = await params;
  const { score: scoreParam, done, error: errorCode, via: from } = await searchParams;
  // Stars tapped on an autopay receipt are for us only: no Google link.
  const internal = from === "receipt";
  const via = internal ? "&via=receipt" : "";

  const invoice = await getInvoiceForRating(token);

  if (!invoice) {
    return (
      <Shell>
        <h1 className="mt-4 text-2xl font-bold">Rating link not found</h1>
        <p className="mt-3 text-[#6b705c]">
          {ERROR_MESSAGES.not_found} Double-check the link, or contact us
          directly.
        </p>
      </Shell>
    );
  }

  const name = firstNameToUse(invoice.customerName);

  if (done === "1") {
    const offerGoogle = !internal && !(await alreadyReviewed(invoice.jobberClientId));
    return (
      <Shell>
        <h1 className="mt-4 text-2xl font-bold">Thanks{name && `, ${name}`}!</h1>
        <p className="mt-3 text-[#6b705c]">
          We appreciate you letting us know. If anything about your last
          visit wasn&apos;t right, we&apos;ll be in touch.
        </p>
        {offerGoogle && (
          <a
            href={await reviewLink()}
            className="mt-6 inline-block rounded-xl border border-[#174734] px-5 py-3 text-sm font-bold text-[#174734] transition hover:bg-white"
          >
            Leave a Google review
          </a>
        )}
      </Shell>
    );
  }

  const selectedScore = Number(scoreParam);
  const hasValidSelection =
    Number.isInteger(selectedScore) && selectedScore >= 1 && selectedScore <= 5;

  const errorBanner = errorCode ? (
    <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
      {ERROR_MESSAGES[errorCode] || "Something went wrong -- please try again."}
    </p>
  ) : null;

  if (hasValidSelection) {
    return (
      <Shell>
        <h1 className="mt-4 text-2xl font-bold">Confirm your rating</h1>
        <p className="mt-3 text-[#6b705c]">
          You selected {selectedScore} of 5 stars ({STAR_LABELS[selectedScore]})
          for invoice {invoice.invoiceNumber}.
        </p>
        {errorBanner}
        <StarLinks token={token} via={via} selected={selectedScore} />
        <form action={submitRating.bind(null, token, selectedScore, internal)} className="mt-6">
          <textarea
            name="comment"
            rows={3}
            maxLength={1000}
            aria-label="Anything we should know?"
            placeholder="Anything we should know? (optional)"
            className="mb-3 w-full rounded-xl border border-[#d9d4c6] bg-white p-3 text-base outline-none focus:border-[#d4af37]"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#174734] px-5 py-4 text-base font-bold text-white transition hover:bg-[#226246]"
          >
            Confirm {selectedScore}-star rating
          </button>
        </form>
        <p className="mt-3 text-xs text-[#6b705c]">
          Picked the wrong one? Tap a different star above, then Confirm.
        </p>
      </Shell>
    );
  }

  if (invoice.existingScore) {
    return (
      <Shell>
        <h1 className="mt-4 text-2xl font-bold">Thanks{name && `, ${name}`}!</h1>
        <p className="mt-3 text-[#6b705c]">
          You already rated invoice {invoice.invoiceNumber}{" "}
          {invoice.existingScore} of 5 stars.
        </p>
        {errorBanner}
        <StarLinks token={token} via={via} selected={invoice.existingScore} />
        <p className="mt-3 text-xs text-[#6b705c]">
          Want to change it? Tap a different star above.
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="mt-4 text-2xl font-bold">How did we do{name && `, ${name}`}?</h1>
      <p className="mt-3 text-[#6b705c]">
        Tap a star to rate your last visit (invoice {invoice.invoiceNumber}).
      </p>
      {errorBanner}
      <StarLinks token={token} via={via} />
    </Shell>
  );
}
