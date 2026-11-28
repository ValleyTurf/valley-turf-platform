import { NextResponse } from "next/server";
import { sendSmsCode } from "@/lib/twoFactorSms";
import { supabaseServer } from "@/lib/supabase-server";
import { verifyPassword } from "@/lib/passwords";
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
import {
  PENDING_2FA_COOKIE,
  PENDING_2FA_MAX_AGE_SECONDS,
  createPendingToken,
} from "@/lib/twoFactorPending";

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "admin" | "staff";
  active: boolean;
  two_factor_enabled: boolean | null;
  two_factor_method: "sms" | "app" | null;
  two_factor_phone: string | null;
};

export async function POST(request: Request) {
  const { email, password } = await request.json();

  if (typeof email !== "string" || typeof password !== "string" || !email) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const lockoutMinutesRemaining = await getLockoutMinutesRemaining(email);

  if (lockoutMinutesRemaining !== null) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many failed attempts. Try again in ${lockoutMinutesRemaining} minute${
          lockoutMinutesRemaining === 1 ? "" : "s"
        }.`,
      },
      { status: 429 }
    );
  }

  const { data, error } = await supabaseServer
    .from("users")
    .select("id, email, name, password_hash, role, active, two_factor_enabled, two_factor_method, two_factor_phone")
    .ilike("email", email.trim())
    .maybeSingle();

  const user = data as UserRow | null;

  // Same response whether the account doesn't exist, is deactivated, or
  // the password is wrong — don't let the login form leak which one it is.
  if (error || !user || !user.active || !verifyPassword(password, user.password_hash)) {
    await recordFailedLoginAttempt(email);
    return NextResponse.json({ success: false }, { status: 401 });
  }

  await clearLoginAttempts(email);

  // Two-step sign-in is on for this account: the password alone does not
  // get a session. Hand back a 5-minute "pending" cookie and let the
  // login page ask for the authenticator code (/api/login/verify).
  if (user.two_factor_enabled) {
    // Texted-code accounts get their code sent right now. If the text
    // can't go out, they can still use a recovery code on the next screen.
    let textFailed = false;
    if (user.two_factor_method === "sms" && user.two_factor_phone) {
      const sendResult = await sendSmsCode(user.id, user.two_factor_phone);
      textFailed = !sendResult.sent && "error" in sendResult;
    }

    const pending = NextResponse.json({
      success: true,
      twoFactorRequired: true,
      method: user.two_factor_method ?? "app",
      textFailed,
    });

    pending.cookies.set(PENDING_2FA_COOKIE, createPendingToken(user.id), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: PENDING_2FA_MAX_AGE_SECONDS,
      path: "/",
    });

    return pending;
  }

  const response = NextResponse.json({ success: true });

  const token = await createSessionToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
  });

  await supabaseServer
    .from("users")
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", user.id);

  return response;
}
