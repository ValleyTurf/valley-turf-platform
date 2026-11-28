"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { recordAuditLog } from "@/lib/auditLog";
import { toE164 } from "@/lib/outboundCallLogic";
import { maskPhone } from "@/lib/smsCode";
import { sendSmsCode, verifySmsCodeForUser } from "@/lib/twoFactorSms";
import {
  consumeRecoveryCode,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  looksLikeRecoveryCode,
  verifyTotp,
} from "@/lib/totp";
import type { SecurityActionState } from "./actionState";

type TotpRow = {
  name: string;
  two_factor_enabled: boolean | null;
  two_factor_method: "sms" | "app" | null;
  two_factor_phone: string | null;
  totp_secret_enc: string | null;
  totp_last_step: number | null;
  two_factor_recovery_hashes: string[] | null;
};

async function loadOwnTotp(userId: string): Promise<TotpRow | null> {
  const { data } = await supabaseServer
    .from("users")
    .select("name, two_factor_enabled, two_factor_method, two_factor_phone, totp_secret_enc, totp_last_step, two_factor_recovery_hashes")
    .eq("id", userId)
    .maybeSingle();

  return (data as TotpRow | null) ?? null;
}

function typedCode(formData: FormData): string {
  const value = formData.get("code");
  return typeof value === "string" ? value.trim() : "";
}

// Starts setup: makes a fresh secret and stores it encrypted but NOT
// enabled. Sign-in is unaffected until the person proves their app works
// by typing a code (confirmTwoFactorSetup).
export async function startTwoFactorSetup(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in.");

  const row = await loadOwnTotp(user.id);
  if (row?.two_factor_enabled) return;

  const { error } = await supabaseServer
    .from("users")
    .update({ totp_secret_enc: encryptSecret(generateTotpSecret()) })
    .eq("id", user.id);

  if (error) throw new Error(`Could not start setup: ${error.message}`);

  revalidatePath("/security");
}

export async function confirmTwoFactorSetup(
  _prev: SecurityActionState,
  formData: FormData
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);

  if (!row?.totp_secret_enc || row.two_factor_enabled) {
    return { error: "Start setup first." };
  }

  const step = verifyTotp(decryptSecret(row.totp_secret_enc), typedCode(formData));

  if (step === null) {
    return { error: "That code didn't match. Wait for a fresh code and try again." };
  }

  const recoveryCodes = generateRecoveryCodes();

  const { error } = await supabaseServer
    .from("users")
    .update({
      two_factor_enabled: true,
      two_factor_method: "app",
      two_factor_enrolled_at: new Date().toISOString(),
      totp_last_step: step,
      two_factor_recovery_hashes: recoveryCodes.map(hashRecoveryCode),
    })
    .eq("id", user.id);

  if (error) return { error: `Could not turn on two-step sign-in: ${error.message}` };

  await recordAuditLog({
    actor: user,
    action: "update",
    entityType: "user",
    entityId: user.id,
    entityLabel: row.name,
    note: "Turned on two-step sign-in",
  });

  revalidatePath("/security");

  return { error: null, recoveryCodes };
}

// Turning it off, or making new recovery codes, needs a current code (or
// an unused recovery code) so a stolen open session can't quietly weaken
// the account.
async function checkCurrentCode(
  userId: string,
  row: TotpRow,
  code: string
): Promise<{ ok: boolean; step: number | null }> {
  if (looksLikeRecoveryCode(code)) {
    const remaining = consumeRecoveryCode(row.two_factor_recovery_hashes ?? [], code);

    if (remaining) {
      await supabaseServer
        .from("users")
        .update({ two_factor_recovery_hashes: remaining })
        .eq("id", userId);
    }

    return { ok: remaining !== null, step: null };
  }

  if (row.two_factor_method === "sms") {
    return { ok: (await verifySmsCodeForUser(userId, code)) === "ok", step: null };
  }

  if (!row.totp_secret_enc) return { ok: false, step: null };

  const step = verifyTotp(decryptSecret(row.totp_secret_enc), code, {
    lastUsedStep: row.totp_last_step,
  });

  return { ok: step !== null, step };
}

export async function disableTwoFactor(
  _prev: SecurityActionState,
  formData: FormData
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);
  if (!row?.two_factor_enabled) return { error: "Two-step sign-in is already off." };

  const check = await checkCurrentCode(user.id, row, typedCode(formData));
  if (!check.ok) return { error: "Enter a current code (or a recovery code) to turn it off." };

  const { error } = await supabaseServer
    .from("users")
    .update({
      two_factor_enabled: false,
      two_factor_method: null,
      two_factor_phone: null,
      sms_code_hash: null,
      sms_code_expires_at: null,
      totp_secret_enc: null,
      two_factor_enrolled_at: null,
      totp_last_step: null,
      two_factor_recovery_hashes: [],
    })
    .eq("id", user.id);

  if (error) return { error: `Could not turn it off: ${error.message}` };

  await recordAuditLog({
    actor: user,
    action: "update",
    entityType: "user",
    entityId: user.id,
    entityLabel: row.name,
    note: "Turned off two-step sign-in",
  });

  revalidatePath("/security");

  return { error: null };
}

export async function regenerateRecoveryCodes(
  _prev: SecurityActionState,
  formData: FormData
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);
  if (!row?.two_factor_enabled) return { error: "Turn on two-step sign-in first." };

  const check = await checkCurrentCode(user.id, row, typedCode(formData));
  if (!check.ok) return { error: "Enter a current code (or a recovery code)." };

  const recoveryCodes = generateRecoveryCodes();

  const { error } = await supabaseServer
    .from("users")
    .update({
      two_factor_recovery_hashes: recoveryCodes.map(hashRecoveryCode),
      ...(check.step !== null ? { totp_last_step: check.step } : {}),
    })
    .eq("id", user.id);

  if (error) return { error: `Could not make new codes: ${error.message}` };

  await recordAuditLog({
    actor: user,
    action: "update",
    entityType: "user",
    entityId: user.id,
    entityLabel: row.name,
    note: "Made new two-step recovery codes",
  });

  revalidatePath("/security");

  return { error: null, recoveryCodes };
}

// ---- Texted-code setup ----

// Step 1: text a code to the number they typed. The number is stored as
// pending (two-step stays OFF) until they type the code back.
export async function startSmsSetup(
  _prev: SecurityActionState,
  formData: FormData
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);
  if (row?.two_factor_enabled) return { error: "Two-step sign-in is already on." };

  const phone = toE164(typeof formData.get("phone") === "string" ? (formData.get("phone") as string) : "");
  if (!phone) return { error: "Enter a mobile number with area code." };

  const { error } = await supabaseServer
    .from("users")
    .update({ two_factor_phone: phone, sms_code_hash: null, sms_code_expires_at: null })
    .eq("id", user.id);

  if (error) return { error: `Could not save that number: ${error.message}` };

  const result = await sendSmsCode(user.id, phone);

  if (!result.sent) {
    return {
      error:
        "waitSeconds" in result
          ? `Wait ${result.waitSeconds} seconds, then try again.`
          : result.error,
    };
  }

  revalidatePath("/security");

  return { error: null, notice: `Code sent to ${maskPhone(phone)}.` };
}

export async function confirmSmsSetup(
  _prev: SecurityActionState,
  formData: FormData
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);
  if (!row?.two_factor_phone || row.two_factor_enabled) {
    return { error: "Send a code to your phone first." };
  }

  const result = await verifySmsCodeForUser(user.id, typedCode(formData));

  if (result !== "ok") {
    return {
      error:
        result === "wrong"
          ? "That code didn't match. Check the text and try again."
          : "That code is no longer valid. Send a new one.",
    };
  }

  const recoveryCodes = generateRecoveryCodes();

  const { error } = await supabaseServer
    .from("users")
    .update({
      two_factor_enabled: true,
      two_factor_method: "sms",
      two_factor_enrolled_at: new Date().toISOString(),
      two_factor_recovery_hashes: recoveryCodes.map(hashRecoveryCode),
    })
    .eq("id", user.id);

  if (error) return { error: `Could not turn on two-step sign-in: ${error.message}` };

  await recordAuditLog({
    actor: user,
    action: "update",
    entityType: "user",
    entityId: user.id,
    entityLabel: row.name,
    note: "Turned on two-step sign-in (texted code)",
  });

  revalidatePath("/security");

  return { error: null, recoveryCodes };
}

// For someone who already has texted codes on and wants to turn it off or
// make new recovery codes: sends them a fresh code to type in.
export async function sendSecurityCode(
  _prev: SecurityActionState
): Promise<SecurityActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You are signed out. Sign in again." };

  const row = await loadOwnTotp(user.id);
  if (!row?.two_factor_enabled || row.two_factor_method !== "sms" || !row.two_factor_phone) {
    return { error: "Texted codes are not on for this login." };
  }

  const result = await sendSmsCode(user.id, row.two_factor_phone);

  if (!result.sent) {
    return {
      error:
        "waitSeconds" in result
          ? `Wait ${result.waitSeconds} seconds, then try again.`
          : result.error,
    };
  }

  return { error: null, notice: `Code sent to ${maskPhone(row.two_factor_phone)}.` };
}
