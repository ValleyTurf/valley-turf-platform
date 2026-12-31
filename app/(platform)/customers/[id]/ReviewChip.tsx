"use client";

import { useState } from "react";
import { ReviewAsk, UndoReview } from "@/app/components/ReviewAsk";
import type { ReviewStanding } from "@/lib/reviewAsksLogic";

const LOOK: Record<ReviewStanding, string> = {
  left: "bg-green-100 text-green-800",
  never: "bg-slate-100 text-slate-700",
  asked: "bg-slate-100 text-slate-700",
  open: "border border-[#174734] bg-white text-[#174734]",
};

// Sits with the other tags under the customer's name: whether they've left a
// Google review, and where to ask for one.
export default function ReviewChip({ clientId, standing, askedOn, reviewerName, message }: { clientId: string; standing: ReviewStanding; askedOn: string | null; reviewerName: string | null; message: string }) {
  const [open, setOpen] = useState(false);
  const label = { left: "Left a Google review", never: "Don't ask for a review", asked: `Asked for a review ${askedOn}`, open: "Ask for a review" }[standing];
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`rounded-full px-2.5 py-1 text-xs font-bold ${LOOK[standing]}`}>
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={(event) => event.target === event.currentTarget && close()}>
          <div role="dialog" aria-label="Google Review" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Google Review</h2>
              <button type="button" onClick={close} className="text-sm font-semibold text-[#6b705c]">
                Close
              </button>
            </div>
            {standing === "open" ? (
              <div className="mt-2">
                <ReviewAsk clientId={clientId} message={message} onDone={close} />
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                <p>
                  {label}
                  {standing === "left" && reviewerName ? ` as ${reviewerName}` : ""}
                </p>
                <UndoReview clientId={clientId} label={standing === "left" ? "They haven't" : standing === "never" ? "OK to ask" : "Ask again"} onDone={close} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
