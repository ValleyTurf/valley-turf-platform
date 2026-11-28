// Pure helpers for texted two-step sign-in codes (no database, no
// network), so the rules are unit-testable. See lib/twoFactorSms.ts for
// the part that actually stores and sends.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const SMS_CODE_TTL_MS = 10 * 60 * 1000;
export const SMS_RESEND_COOLDOWN_MS = 30 * 1000;
export const SMS_MAX_ATTEMPTS = 5;

export function generateSmsCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashSmsCode(userId: string, code: string): string {
  return createHash("sha256").update(`sms:${userId}:${code.replace(/\s/g, "")}`).digest("hex");
}

export function smsCodeMessage(code: string): string {
  return `Valley Turf Revival sign-in code: ${code}. It expires in 10 minutes. If this wasn't you, change your password.`;
}

export type SmsCodeState = {
  hash: string | null;
  expiresAt: string | null;
  attempts: number | null;
};

export type SmsCodeResult = "ok" | "none" | "expired" | "locked" | "wrong";

export function checkSmsCode(
  userId: string,
  state: SmsCodeState,
  input: string,
  nowMs: number = Date.now()
): SmsCodeResult {
  if (!state.hash || !state.expiresAt) return "none";
  if (nowMs > new Date(state.expiresAt).getTime()) return "expired";
  if ((state.attempts ?? 0) >= SMS_MAX_ATTEMPTS) return "locked";

  const given = Buffer.from(hashSmsCode(userId, input));
  const stored = Buffer.from(state.hash);

  return given.length === stored.length && timingSafeEqual(given, stored) ? "ok" : "wrong";
}

// Seconds the caller must still wait before another text may be sent
// (0 means go ahead).
export function resendWaitSeconds(sentAt: string | null, nowMs: number = Date.now()): number {
  if (!sentAt) return 0;

  const remaining = new Date(sentAt).getTime() + SMS_RESEND_COOLDOWN_MS - nowMs;
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export function maskPhone(e164: string | null): string {
  if (!e164) return "your phone";
  return `***-***-${e164.slice(-4)}`;
}

// True while a texted code's expiry is still in the future.
export function codeStillValid(expiresAt: string | null, nowMs: number = Date.now()): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() > nowMs;
}
