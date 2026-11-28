import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase-server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import {
  clearLoginAttempts,
  getLockoutMinutesRemaining,
  recordFailedLoginAttempt,
} from "@/lib/loginAttempts";
import { PENDING_2FA_COOKIE, verifyPendingToken } from "@/lib/twoFactorPending";
import { sendSmsCode, verifySmsCodeForUser } from "@/lib/twoFactorSms";
import {
  consumeRecoveryCode,
  decryptSecret,
  looksLikeRecoveryCode,
  verifyTotp,
} from "@/lib/totp";

// Second step of sign-in: the password already passed (that is what the
// pending cookie proves), now check the 6-digit authenticator code or a
// one-time recovery code. Wrong guesses count against the same
// 5-failures / 15-minute lockout as passwords, under a separate key so
// the two don't mask each other.

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "manager" | "staff";
  active: boolean;
  two_factor_enabled: boolean | null;
  two_factor_method: "sms" | "app" | null;
  two_factor_phone: string | null;
  totp_secret_enc: string | null;
  totp_last_step: number | null;
  two_factor_recovery_hashes: string[] | null;
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  const cookieStore = await cookies();
  const userId = verifyPendingToken(cookieStore.get(PENDING_2FA_COOKIE)?.value);

  if (!userId) {
    return NextResponse.json(
      { success: false, expired: true, error: "That sign-in expired. Enter your password again." },
      { status: 401 }
    );
  }

  const { data } = await supabaseServer
    .from("users")
    .select(
      "id, email, name, role, active, two_factor_enabled, two_factor_method, two_factor_phone, totp_secret_enc, totp_last_step, two_factor_recovery_hashes"
    )
    .eq("id", userId)
    .maybeSingle();

  const user = data as UserRow | null;

  if (!user || !user.active || !user.two_factor_enabled) {
    return NextResponse.json(
      { success: false, expired: true, error: "That sign-in expired. Enter your password again." },
      { status: 401 }
    );
  }

  const attemptKey = `2fa:${user.email}`;
  const lockoutMinutes = await getLockoutMinutesRemaining(attemptKey);

  if (lockoutMinutes !== null) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many wrong codes. Try again in ${lockoutMinutes} minute${
          lockoutMinutes === 1 ? "" : "s"
        }.`,
      },
      { status: 429 }
    );
  }

  // "Send it again" from the code screen (texted-code accounts only; the
  // 30-second cooldown inside sendSmsCode keeps this from being spammed).
  if (body?.resend === true) {
    if (user.two_factor_method !== "sms" || !user.two_factor_phone) {
      return NextResponse.json({ success: false, error: "Nothing to resend." }, { status: 400 });
    }

    const result = await sendSmsCode(user.id, user.two_factor_phone);

    if (result.sent) return NextResponse.json({ success: true, resent: true });

    return NextResponse.json(
      {
        success: false,
        error:
          "waitSeconds" in result
            ? `Wait ${result.waitSeconds} seconds before asking for another text.`
            : result.error,
      },
      { status: 429 }
    );
  }

  let accepted = false;
  const updates: Record<string, unknown> = {
    last_login_at: new Date().toISOString(),
  };

  if (user.two_factor_method === "sms" && !looksLikeRecoveryCode(code)) {
    const result = await verifySmsCodeForUser(user.id, code);

    if (result === "ok") {
      accepted = true;
    } else if (result === "expired" || result === "none" || result === "locked") {
      // Not a wrong guess to count against them - the code simply is not
      // usable any more. Tell them to ask for a new text.
      return NextResponse.json(
        {
          success: false,
          error:
            result === "locked"
              ? "Too many wrong tries on that code. Tap Text me a new code."
              : "That code expired. Tap Text me a new code.",
        },
        { status: 401 }
      );
    }
  } else if (looksLikeRecoveryCode(code)) {
    const remaining = consumeRecoveryCode(user.two_factor_recovery_hashes ?? [], code);

    if (remaining) {
      accepted = true;
      updates.two_factor_recovery_hashes = remaining;
    }
  } else if (user.totp_secret_enc) {
    const step = verifyTotp(decryptSecret(user.totp_secret_enc), code, {
      lastUsedStep: user.totp_last_step,
    });

    if (step !== null) {
      accepted = true;
      updates.totp_last_step = step;
    }
  }

  if (!accepted) {
    await recordFailedLoginAttempt(attemptKey);
    return NextResponse.json(
      { success: false, error: "That code didn't work. Try the newest code from your app." },
      { status: 401 }
    );
  }

  await clearLoginAttempts(attemptKey);

  const response = NextResponse.json({
    success: true,
    recoveryCodesLeft:
      (updates.two_factor_recovery_hashes as string[] | undefined)?.length ??
      user.two_factor_recovery_hashes?.length ??
      0,
  });

  response.cookies.set(
    SESSION_COOKIE_NAME,
    await createSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    }),
    {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    }
  );

  response.cookies.set(PENDING_2FA_COOKIE, "", { path: "/", maxAge: 0 });

  await supabaseServer.from("users").update(updates).eq("id", user.id);

  return response;
}
