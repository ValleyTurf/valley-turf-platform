// Pure half of lib/disputes.ts: plain words for Stripe's dispute statuses
// and reasons, and what staff should be told.

export type DisputeStage = "respond" | "review" | "won" | "lost" | "closed";

export function disputeStage(status: string): DisputeStage {
  if (status.endsWith("needs_response")) return "respond";
  if (status.endsWith("under_review")) return "review";
  if (status === "won" || status === "lost") return status;
  return "closed";
}

const REASONS: Record<string, string> = {
  bank_cannot_process: "Their bank couldn't process it",
  credit_not_processed: "They say they're owed a refund",
  customer_initiated: "The customer asked their bank to reverse it",
  debit_not_authorized: "They say they didn't approve the bank payment",
  duplicate: "They say they were charged twice",
  fraudulent: "They say they didn't make this payment",
  incorrect_account_details: "Wrong account details",
  insufficient_funds: "Not enough money in their account",
  product_not_received: "They say they didn't get the service",
  product_unacceptable: "They say the service wasn't as described",
  subscription_canceled: "They say they had canceled",
  unrecognized: "They don't recognize the charge",
};

export function disputeReason(reason: string | null): string {
  return (reason && REASONS[reason]) || "No reason given";
}

const SOON_MS = 3 * 86_400_000;

// What to tell staff now, or null when there's nothing new. "respond" goes
// out once, then again when the deadline is close; the outcome goes out
// once.
export function disputeAlert(
  dispute: { status: string; respondBy: string | null },
  alerted: string | null,
  now: Date = new Date()
): string | null {
  const stage = disputeStage(dispute.status);
  let next: string | null = null;

  if (stage === "respond") {
    const left = dispute.respondBy ? Date.parse(dispute.respondBy) - now.getTime() : null;
    if (left !== null && left <= 0) return null;
    next = left !== null && left <= SOON_MS ? "respond-soon" : "respond";
    // Don't step back from the reminder to the first notice.
    if (next === "respond" && alerted === "respond-soon") return null;
  } else if (stage === "won" || stage === "lost") {
    // Only worth saying if they were told about it in the first place.
    if (alerted) next = stage;
  }

  return next && next !== alerted ? next : null;
}
