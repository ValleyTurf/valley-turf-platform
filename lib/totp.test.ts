import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  consumeRecoveryCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  hotp,
  looksLikeRecoveryCode,
  verifyTotp,
} from "./totp";

// RFC 6238 appendix B: secret "12345678901234567890", SHA1.
const RFC_SECRET = Buffer.from("12345678901234567890");
const RFC_SECRET_B32 = base32Encode(RFC_SECRET);

describe("totp", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(hotp(RFC_SECRET, Math.floor(59 / 30), 8)).toBe("94287082");
    expect(hotp(RFC_SECRET, Math.floor(1111111109 / 30), 8)).toBe("07081804");
    expect(hotp(RFC_SECRET, Math.floor(20000000000 / 30), 8)).toBe("65353130");
  });

  it("round-trips base32", () => {
    expect(base32Decode(RFC_SECRET_B32).equals(RFC_SECRET)).toBe(true);
    expect(base32Decode(RFC_SECRET_B32.toLowerCase()).equals(RFC_SECRET)).toBe(true);
  });

  it("accepts the right code and one step of drift, rejects others", () => {
    const nowMs = 59_000;
    expect(verifyTotp(RFC_SECRET_B32, "287082", { nowMs })).toBe(1);
    expect(verifyTotp(RFC_SECRET_B32, "287 082", { nowMs })).toBe(1);
    expect(verifyTotp(RFC_SECRET_B32, "287082", { nowMs: nowMs + 30_000 })).toBe(1);
    expect(verifyTotp(RFC_SECRET_B32, "287082", { nowMs: nowMs + 90_000 })).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, "000000", { nowMs })).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, "12345", { nowMs })).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, "abcdef", { nowMs })).toBeNull();
  });

  it("refuses to accept the same step twice", () => {
    expect(verifyTotp(RFC_SECRET_B32, "287082", { nowMs: 59_000, lastUsedStep: 1 })).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, "287082", { nowMs: 59_000, lastUsedStep: 0 })).toBe(1);
  });
});

describe("recovery codes", () => {
  it("makes eight distinct, well-formed codes", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) expect(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(code)).toBe(true);
  });

  it("uses each code once, ignoring case and dashes", () => {
    const codes = generateRecoveryCodes();
    const hashes = codes.map(hashRecoveryCode);

    const remaining = consumeRecoveryCode(hashes, codes[2].toLowerCase().replace("-", " "));
    expect(remaining).toHaveLength(7);
    expect(consumeRecoveryCode(remaining!, codes[2])).toBeNull();
    expect(consumeRecoveryCode(hashes, "ZZZZZ-ZZZZZ")).toBeNull();
  });

  it("tells recovery codes from 6-digit codes", () => {
    expect(looksLikeRecoveryCode("ABCDE-23456")).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
    expect(looksLikeRecoveryCode("123 456")).toBe(false);
  });
});
