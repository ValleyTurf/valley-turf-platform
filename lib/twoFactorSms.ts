// Stores and texts the sign-in code (the rules live in lib/smsCode.ts).
// Uses the CRM's Twilio number directly via sendTwilioMessage, NOT
// sendManualSms, so these never get written into a customer's contact
// history.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { sendTwilioMessage } from "@/lib/twilioSend";
import {
  SMS_CODE_TTL_MS,
  checkSmsCode,
  generateSmsCode,
  hashSmsCode,
  resendWaitSeconds,
  smsCodeMessage,
} from "@/lib/smsCode";

export type SendCodeResult =
  | { sent: true }
  | { sent: false; waitSeconds: number }
  | { sent: false; error: string };

export async function sendSmsCode(userId: string, toPhone: string): Promise<SendCodeResult> {
  const { data } = await supabaseServer
    .from("users")
    .select("sms_code_sent_at")
    .eq("id", userId)
    .maybeSingle();

  const wait = resendWaitSeconds((data as { sms_code_sent_at: string | null } | null)?.sms_code_sent_at ?? null);
  if (wait > 0) return { sent: false, waitSeconds: wait };

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return { sent: false, error: "Texting is not set up on this server." };
  }

  const code = generateSmsCode();
  const now = Date.now();

  const { error } = await supabaseServer
    .from("users")
    .update({
      sms_code_hash: hashSmsCode(userId, code),
      sms_code_expires_at: new Date(now + SMS_CODE_TTL_MS).toISOString(),
      sms_code_sent_at: new Date(now).toISOString(),
      sms_code_attempts: 0,
    })
    .eq("id", userId);

  if (error) return { sent: false, error: "Could not prepare a code." };

  try {
    const response = await sendTwilioMessage({
      accountSid,
      authToken,
      to: toPhone,
      from: fromNumber,
      body: smsCodeMessage(code),
    });

    if (!response.ok) {
      console.error("Two-step code text failed:", response.status, await response.text());
      return { sent: false, error: "The text could not be sent." };
    }
  } catch (sendError) {
    console.error("Two-step code text failed:", sendError);
    return { sent: false, error: "The text could not be sent." };
  }

  return { sent: true };
}

type SmsRow = {
  sms_code_hash: string | null;
  sms_code_expires_at: string | null;
  sms_code_attempts: number | null;
};

// Checks a typed code against the stored one. A right code is used up; a
// wrong one counts toward the 5-guess limit.
export async function verifySmsCodeForUser(
  userId: string,
  input: string
): Promise<"ok" | "none" | "expired" | "locked" | "wrong"> {
  const { data } = await supabaseServer
    .from("users")
    .select("sms_code_hash, sms_code_expires_at, sms_code_attempts")
    .eq("id", userId)
    .maybeSingle();

  const row = data as SmsRow | null;
  if (!row) return "none";

  const result = checkSmsCode(
    userId,
    { hash: row.sms_code_hash, expiresAt: row.sms_code_expires_at, attempts: row.sms_code_attempts },
    input
  );

  if (result === "ok") {
    await supabaseServer
      .from("users")
      .update({ sms_code_hash: null, sms_code_expires_at: null, sms_code_attempts: 0 })
      .eq("id", userId);
  } else if (result === "wrong") {
    await supabaseServer
      .from("users")
      .update({ sms_code_attempts: (row.sms_code_attempts ?? 0) + 1 })
      .eq("id", userId);
  }

  return result;
}
