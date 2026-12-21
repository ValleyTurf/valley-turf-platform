"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [method, setMethod] = useState<"sms" | "app">("app");
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (res.ok) {
      const body = await res.json().catch(() => null);

      if (body?.twoFactorRequired) {
        setMethod(body.method === "sms" ? "sms" : "app");
        setNotice(
          body.textFailed
            ? "We couldn't send the text. Use one of your recovery codes."
            : null
        );
        setNeedsCode(true);
        return;
      }

      router.push("/");
      router.refresh();
      return;
    }

    if (res.status === 429) {
      const body = await res.json().catch(() => null);
      setError(body?.error || "Too many failed attempts. Try again later.");
      return;
    }

    setError("Incorrect email or password.");
  }

  async function handleCodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const res = await fetch("/api/login/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });

    if (res.ok) {
      router.push("/");
      router.refresh();
      return;
    }

    const body = await res.json().catch(() => null);

    if (body?.expired) {
      setNeedsCode(false);
      setCode("");
      setPassword("");
    }

    setError(body?.error || "That code didn't work.");
  }

  async function handleResend() {
    setError(null);
    setNotice(null);

    const res = await fetch("/api/login/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resend: true }),
    });

    const body = await res.json().catch(() => null);

    if (res.ok) {
      setNotice("New code sent.");
      return;
    }

    setError(body?.error || "Could not send a new code.");
  }

  if (needsCode) {
    return (
      <main className="crm-font flex min-h-screen items-center justify-center bg-[#F7F6F2] p-8">
        <div className="w-full max-w-sm rounded-2xl border border-[#D9E4D4] bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-[#0E3B2E]">Two-step sign-in</h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            {method === "sms"
              ? "We texted a 6-digit code to your phone. Enter it here, or use one of your recovery codes."
              : "Enter the 6-digit code from your authenticator app, or one of your recovery codes."}
          </p>

          <form onSubmit={handleCodeSubmit} className="mt-6 space-y-4">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              inputMode="text"
              autoComplete="one-time-code"
              className="w-full rounded-xl border border-[#D9E4D4] bg-white p-3 text-center text-xl tracking-widest text-[#0E3B2E] outline-none focus:border-[#D4A32A]"
              autoFocus
            />

            {notice && (
              <p className="text-sm font-semibold text-[#2E6B3F]">{notice}</p>
            )}

            {error && (
              <p className="text-sm font-semibold text-red-600">{error}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-[#0E3B2E] px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-[#2E6B3F]"
            >
              Verify
            </button>

            {method === "sms" && (
              <button
                type="button"
                onClick={handleResend}
                className="w-full text-sm text-[#0E3B2E] underline"
              >
                Text me a new code
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNeedsCode(false);
                setCode("");
                setError(null);
              }}
              className="w-full text-sm text-[#6B7280] underline"
            >
              Back to sign in
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="crm-font flex min-h-screen items-center justify-center bg-[#F7F6F2] p-8">
      <div className="w-full max-w-sm rounded-2xl border border-[#D9E4D4] bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-[#0E3B2E]">
          Valley Turf Revival
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">Sign in to your account</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="username"
            className="w-full rounded-xl border border-[#D9E4D4] bg-white p-3 text-[#0E3B2E] outline-none focus:border-[#D4A32A]"
            autoFocus
          />

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="w-full rounded-xl border border-[#D9E4D4] bg-white p-3 text-[#0E3B2E] outline-none focus:border-[#D4A32A]"
          />

          {error && (
            <p className="text-sm font-semibold text-red-600">{error}</p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-[#0E3B2E] px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-[#2E6B3F]"
          >
            Log In
          </button>
        </form>
      </div>
    </main>
  );
}
