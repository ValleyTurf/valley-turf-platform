import { describe, it, expect } from "vitest";
import { resolveQueuedTime, stopTimeAfterStart } from "./offlineTime";

const now = new Date("2026-12-07T18:00:00.000Z");

describe("resolveQueuedTime", () => {
  it("keeps a recent phone time", () => {
    expect(resolveQueuedTime("2026-12-07T16:30:00.000Z", now)).toBe("2026-12-07T16:30:00.000Z");
  });
  it("pulls a future time back to now", () => {
    expect(resolveQueuedTime("2026-12-07T18:10:00.000Z", now)).toBe(now.toISOString());
  });
  it("uses now for a missing, bad or very old time", () => {
    expect(resolveQueuedTime(null, now)).toBe(now.toISOString());
    expect(resolveQueuedTime("nope", now)).toBe(now.toISOString());
    expect(resolveQueuedTime("2026-11-01T00:00:00.000Z", now)).toBe(now.toISOString());
  });
});

describe("stopTimeAfterStart", () => {
  it("never stops before it started", () => {
    expect(stopTimeAfterStart("2026-12-07T10:00:00.000Z", "2026-12-07T09:00:00.000Z")).toBe("2026-12-07T10:00:00.000Z");
    expect(stopTimeAfterStart("2026-12-07T10:00:00.000Z", "2026-12-07T11:00:00.000Z")).toBe("2026-12-07T11:00:00.000Z");
  });
});
