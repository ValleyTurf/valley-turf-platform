// Short-lived "password was right, second step still pending" cookie.
// Issued by /api/login when the account has two-step sign-in on, and
// consumed by /api/login/verify. It proves only that the password step
// passed within the last 5 minutes - it is NOT a session and unlocks
// nothing on its own (proxy.ts only recognizes vtr_session).
import { createHmac, timingSafeEqual } from "node:crypto";

export const PENDING_2FA_COOKIE = "vtr_2fa";
export const PENDING_2FA_MAX_AGE_SECONDS = 5 * 60;

function sign(payload: string): string {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret) throw new Error("AUTH_SESSION_SECRET is not set.");

  return createHmac("sha256", secret).update(`pending-2fa:${payload}`).digest("hex");
}

export function createPendingToken(userId: string, nowMs = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: nowMs + PENDING_2FA_MAX_AGE_SECONDS * 1000 })
  ).toString("base64url");

  return `${payload}.${sign(payload)}`;
}

export function verifyPendingToken(
  token: string | undefined | null,
  nowMs = Date.now()
): string | null {
  if (!token) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number") return null;
    if (nowMs > parsed.exp) return null;

    return parsed.uid;
  } catch {
    return null;
  }
}
