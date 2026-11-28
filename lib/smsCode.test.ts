import { describe, expect, it } from "vitest";
import {
  checkSmsCode,
  generateSmsCode,
  hashSmsCode,
  maskPhone,
  resendWaitSeconds,
} from "./smsCode";

const NOW = Date.parse("2026-11-28T12:00:00Z");
const state = (code: string, extra: Partial<{ expiresAt: string; attempts: number }> = {}) => ({
  hash: hashSmsCode("u1", code),
  expiresAt: extra.expiresAt ?? new Date(NOW + 5 * 60_000).toISOString(),
  attempts: extra.attempts ?? 0,
});

describe("smsCode", () => {
  it("makes 6-digit codes", () => {
    for (let i = 0; i < 50; i += 1) expect(/^\d{6}$/.test(generateSmsCode())).toBe(true);
  });

  it("accepts the right code (spaces ok) and rejects wrong ones", () => {
    expect(checkSmsCode("u1", state("123456"), "123456", NOW)).toBe("ok");
    expect(checkSmsCode("u1", state("123456"), "123 456", NOW)).toBe("ok");
    expect(checkSmsCode("u1", state("123456"), "654321", NOW)).toBe("wrong");
  });

  it("ties a code to its user", () => {
    expect(checkSmsCode("u2", state("123456"), "123456", NOW)).toBe("wrong");
  });

  it("expires, locks after 5 wrong guesses, and handles no code", () => {
    const expired = state("123456", { expiresAt: new Date(NOW - 1).toISOString() });
    expect(checkSmsCode("u1", expired, "123456", NOW)).toBe("expired");
    expect(checkSmsCode("u1", state("123456", { attempts: 5 }), "123456", NOW)).toBe("locked");
    expect(checkSmsCode("u1", { hash: null, expiresAt: null, attempts: 0 }, "123456", NOW)).toBe("none");
  });

  it("enforces a 30 second resend cooldown", () => {
    expect(resendWaitSeconds(null, NOW)).toBe(0);
    expect(resendWaitSeconds(new Date(NOW - 10_000).toISOString(), NOW)).toBe(20);
    expect(resendWaitSeconds(new Date(NOW - 31_000).toISOString(), NOW)).toBe(0);
  });

  it("masks all but the last four digits", () => {
    expect(maskPhone("+16025551234")).toBe("***-***-1234");
    expect(maskPhone(null)).toBe("your phone");
  });
});
