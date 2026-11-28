import { describe, expect, it } from "vitest";
import { cleanTranscript, shouldStoreTranscript } from "./voicemailTranscriptLogic";

describe("voicemail transcripts", () => {
  it("tidies whitespace", () => {
    expect(cleanTranscript("  Hi,  this is\n Sam  ")).toBe("Hi, this is Sam");
    expect(cleanTranscript(null)).toBe("");
  });

  it("stores only finished, non-empty transcripts", () => {
    expect(shouldStoreTranscript("completed", "Hello there")).toBe(true);
    expect(shouldStoreTranscript("completed", "   ")).toBe(false);
    expect(shouldStoreTranscript("failed", "Hello")).toBe(false);
    expect(shouldStoreTranscript(undefined, "Hello")).toBe(false);
  });
});
