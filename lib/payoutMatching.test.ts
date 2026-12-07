import { describe, it, expect } from "vitest";
import { suggestPayoutsForDeposit, type PayoutCandidate } from "./payoutMatching";

const payout = (payoutId: string, amount: number, arrivalDate: string, source: "stripe" | "jobber" = "stripe"): PayoutCandidate => ({
  source,
  payoutId,
  amount,
  arrivalDate,
  grossAmount: null,
  feeAmount: null,
});

describe("suggestPayoutsForDeposit", () => {
  const deposit = { amount: 476.18, date: "2026-12-05", text: "STRIPE TRANSFER" };

  it("matches the exact amount within a few days", () => {
    const hits = suggestPayoutsForDeposit(deposit, [payout("po_1", 476.18, "2026-12-04"), payout("po_2", 476.19, "2026-12-04")], new Set());
    expect(hits.map((p) => p.payoutId)).toEqual(["po_1"]);
  });
  it("skips payouts too far away or already used", () => {
    expect(suggestPayoutsForDeposit(deposit, [payout("po_1", 476.18, "2026-11-20")], new Set())).toEqual([]);
    expect(suggestPayoutsForDeposit(deposit, [payout("po_1", 476.18, "2026-12-05")], new Set(["po_1"]))).toEqual([]);
  });
  it("prefers the source named in the bank text, then the closest date", () => {
    const hits = suggestPayoutsForDeposit(
      deposit,
      [payout("jb_1", 476.18, "2026-12-05", "jobber"), payout("po_far", 476.18, "2026-12-01"), payout("po_near", 476.18, "2026-12-04")],
      new Set()
    );
    expect(hits.map((p) => p.payoutId)).toEqual(["po_near", "po_far", "jb_1"]);
  });
});
