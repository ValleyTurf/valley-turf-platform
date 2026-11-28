import { describe, expect, it } from "vitest";
import { createPendingToken, verifyPendingToken } from "./twoFactorPending";

process.env.AUTH_SESSION_SECRET = "test-secret-for-pending-token";

describe("pending two-step token", () => {
  it("round-trips a user id before it expires", () => {
    const now = 1_000_000;
    const token = createPendingToken("user-1", now);
    expect(verifyPendingToken(token, now + 60_000)).toBe("user-1");
  });

  it("expires after five minutes", () => {
    const now = 1_000_000;
    const token = createPendingToken("user-1", now);
    expect(verifyPendingToken(token, now + 5 * 60_000 + 1)).toBeNull();
  });

  it("rejects tampering and junk", () => {
    const token = createPendingToken("user-1", 1_000_000);
    const [payload] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "admin", exp: 9e15 })).toString("base64url");
    expect(verifyPendingToken(`${forged}.${token.split(".")[1]}`, 1_000_001)).toBeNull();
    expect(verifyPendingToken(`${payload}.deadbeef`, 1_000_001)).toBeNull();
    expect(verifyPendingToken("junk", 1_000_001)).toBeNull();
    expect(verifyPendingToken(null, 1_000_001)).toBeNull();
  });
});
