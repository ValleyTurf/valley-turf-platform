"use client";

import { useActionState } from "react";
import {
  confirmSmsSetup,
  confirmTwoFactorSetup,
  disableTwoFactor,
  regenerateRecoveryCodes,
  sendSecurityCode,
  startSmsSetup,
  startTwoFactorSetup,
} from "./actions";
import { initialSecurityState, type SecurityActionState } from "./actionState";

const inputClass =
  "w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-center text-lg tracking-widest outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
const primaryButton =
  "rounded-lg bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#2E6B3F] disabled:opacity-60";
const outlineButton =
  "rounded-lg border border-[#174734] px-4 py-2 text-sm font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white disabled:opacity-60";

function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-xl border-2 border-[#d4af37] bg-[#fffaf0] p-4">
      <p className="text-sm font-bold text-[#174734]">
        Save these recovery codes now. They are shown only once.
      </p>
      <p className="mt-1 text-xs text-[#6b705c]">
        Each code works one time if you lose your phone. Store them somewhere
        safe, like a password manager.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm font-bold">
        {codes.map((code) => (
          <li key={code} className="rounded bg-white px-2 py-1">
            {code}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ErrorText({ message }: { message: string | null }) {
  return message ? (
    <p className="text-sm font-semibold text-red-600">{message}</p>
  ) : null;
}

export function StartSetupButton() {
  return (
    <form action={startTwoFactorSetup}>
      <button type="submit" className={primaryButton}>
        Set up two-step sign-in
      </button>
    </form>
  );
}

export function ConfirmSetupForm() {
  const [state, formAction, isPending] = useActionState<SecurityActionState, FormData>(
    confirmTwoFactorSetup,
    initialSecurityState
  );

  if (state.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} />;

  return (
    <form action={formAction} className="space-y-3">
      <label className="text-xs font-bold text-[#9c7a20]">
        Enter the 6-digit code your app shows
      </label>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        className={inputClass}
      />
      <ErrorText message={state.error} />
      <button type="submit" disabled={isPending} className={primaryButton}>
        {isPending ? "Checking..." : "Turn on"}
      </button>
    </form>
  );
}

export function RegenerateCodesForm() {
  const [state, formAction, isPending] = useActionState<SecurityActionState, FormData>(
    regenerateRecoveryCodes,
    initialSecurityState
  );

  if (state.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} />;

  return (
    <form action={formAction} className="space-y-3">
      <label className="text-xs font-bold text-[#9c7a20]">
        Make new recovery codes (old ones stop working)
      </label>
      <input name="code" placeholder="Current code or recovery code" className={inputClass} />
      <ErrorText message={state.error} />
      <button type="submit" disabled={isPending} className={outlineButton}>
        {isPending ? "Working..." : "Make new codes"}
      </button>
    </form>
  );
}

export function DisableForm() {
  const [state, formAction, isPending] = useActionState<SecurityActionState, FormData>(
    disableTwoFactor,
    initialSecurityState
  );

  return (
    <form action={formAction} className="space-y-3">
      <label className="text-xs font-bold text-[#9c7a20]">
        Turn off two-step sign-in
      </label>
      <input name="code" placeholder="Current code or recovery code" className={inputClass} />
      <ErrorText message={state.error} />
      <button type="submit" disabled={isPending} className={outlineButton}>
        {isPending ? "Working..." : "Turn off"}
      </button>
    </form>
  );
}

const phoneInputClass =
  "w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

// Step 1 of texted-code setup (also used to ask for another text).
export function SmsStartForm({ defaultPhone, resend }: { defaultPhone: string; resend: boolean }) {
  const [state, formAction, isPending] = useActionState<SecurityActionState, FormData>(
    startSmsSetup,
    initialSecurityState
  );

  return (
    <form action={formAction} className="space-y-3">
      <label className="text-xs font-bold text-[#9c7a20]">Your mobile number</label>
      <input
        name="phone"
        type="tel"
        defaultValue={defaultPhone}
        placeholder="(602) 555-1234"
        autoComplete="tel"
        className={phoneInputClass}
      />
      {state.notice && <p className="text-sm font-semibold text-[#2E6B3F]">{state.notice}</p>}
      <ErrorText message={state.error} />
      <button type="submit" disabled={isPending} className={resend ? outlineButton : primaryButton}>
        {isPending ? "Sending..." : resend ? "Text me a new code" : "Text me a code"}
      </button>
    </form>
  );
}

// Step 2 of texted-code setup.
export function SmsConfirmForm() {
  const [state, formAction, isPending] = useActionState<SecurityActionState, FormData>(
    confirmSmsSetup,
    initialSecurityState
  );

  if (state.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} />;

  return (
    <form action={formAction} className="space-y-3">
      <label className="text-xs font-bold text-[#9c7a20]">
        Enter the 6-digit code we texted you
      </label>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        className={inputClass}
      />
      <ErrorText message={state.error} />
      <button type="submit" disabled={isPending} className={primaryButton}>
        {isPending ? "Checking..." : "Turn on"}
      </button>
    </form>
  );
}

// For texted-code accounts: needs a fresh code before turning it off or
// making new recovery codes.
export function SendSecurityCodeForm() {
  const [state, formAction, isPending] = useActionState<SecurityActionState>(
    sendSecurityCode,
    initialSecurityState
  );

  return (
    <form action={formAction} className="space-y-2">
      <button type="submit" disabled={isPending} className={outlineButton}>
        {isPending ? "Sending..." : "Text me a code first"}
      </button>
      {state.notice && <p className="text-sm font-semibold text-[#2E6B3F]">{state.notice}</p>}
      <ErrorText message={state.error} />
    </form>
  );
}
