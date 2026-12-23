import { describe, expect, it } from "vitest";
import { draftIsReachable, draftWasFinished } from "./quoteDraftLogic";

describe("quoteDraftLogic", () => {
  it("needs a full phone number or email", () => {
    expect(draftIsReachable({ phone: "(480) 555-1212", email: "" })).toBe(true);
    expect(draftIsReachable({ phone: "+1 480 555 1212" })).toBe(true);
    expect(draftIsReachable({ phone: "480555", email: "jane@" })).toBe(false);
    expect(draftIsReachable({ phone: "", email: "jane@example.com" })).toBe(true);
    expect(draftIsReachable({})).toBe(false);
  });

  it("drops a draft once the same person becomes a lead afterwards", () => {
    const draft = { phone: "4805551212", email: null, created_at: "2026-12-22T10:00:00Z" };
    const lead = (phone: string | null, created_at: string) => ({ phone, email: null, created_at });
    expect(draftWasFinished(draft, [lead("(480) 555-1212", "2026-12-22T11:00:00Z")])).toBe(true);
    expect(draftWasFinished(draft, [lead("(480) 555-1212", "2026-12-01T11:00:00Z")])).toBe(false);
    expect(draftWasFinished(draft, [lead("4805559999", "2026-12-22T11:00:00Z")])).toBe(false);
    expect(draftWasFinished(draft, [lead(null, "2026-12-22T11:00:00Z")])).toBe(false);
  });
});
