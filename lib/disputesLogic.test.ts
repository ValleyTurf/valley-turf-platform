import { describe, expect, it } from "vitest";
import { disputeAlert, disputeReason, disputeStage } from "./disputesLogic";

const now = new Date("2026-12-25T18:00:00Z");
const open = { status: "needs_response", respondBy: "2027-01-05T23:59:59Z" };

describe("disputeStage", () => {
  it("reads both chargebacks and early inquiries", () => {
    expect(disputeStage("needs_response")).toBe("respond");
    expect(disputeStage("warning_needs_response")).toBe("respond");
    expect(disputeStage("under_review")).toBe("review");
    expect(disputeStage("warning_closed")).toBe("closed");
    expect(disputeStage("lost")).toBe("lost");
  });
});

describe("disputeAlert", () => {
  it("tells staff once about a new dispute", () => {
    expect(disputeAlert(open, null, now)).toBe("respond");
    expect(disputeAlert(open, "respond", now)).toBe(null);
  });

  it("reminds once when three days or less are left", () => {
    const soon = { ...open, respondBy: "2026-12-27T18:00:00Z" };
    expect(disputeAlert(soon, "respond", now)).toBe("respond-soon");
    expect(disputeAlert(soon, "respond-soon", now)).toBe(null);
    expect(disputeAlert(soon, null, now)).toBe("respond-soon");
  });

  it("stays quiet past the deadline and while the bank decides", () => {
    expect(disputeAlert({ ...open, respondBy: "2026-12-20T00:00:00Z" }, null, now)).toBe(null);
    expect(disputeAlert({ status: "under_review", respondBy: null }, "respond", now)).toBe(null);
  });

  it("gives the outcome, but not for old disputes nobody was told about", () => {
    expect(disputeAlert({ status: "won", respondBy: null }, "respond", now)).toBe("won");
    expect(disputeAlert({ status: "lost", respondBy: null }, null, now)).toBe(null);
  });
});

describe("disputeReason", () => {
  it("uses plain words", () => {
    expect(disputeReason("fraudulent")).toBe("They say they didn't make this payment");
    expect(disputeReason("something_new")).toBe("No reason given");
  });
});
