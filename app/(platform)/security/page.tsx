import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { decryptSecret, otpauthUrl } from "@/lib/totp";
import { codeStillValid, maskPhone } from "@/lib/smsCode";
import {
  ConfirmSetupForm,
  DisableForm,
  RegenerateCodesForm,
  SendSecurityCodeForm,
  SmsConfirmForm,
  SmsStartForm,
  StartSetupButton,
} from "./SecurityForms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type TotpRow = {
  phone: string | null;
  two_factor_phone: string | null;
  two_factor_method: "sms" | "app" | null;
  sms_code_expires_at: string | null;
  two_factor_enabled: boolean | null;
  totp_secret_enc: string | null;
  two_factor_enrolled_at: string | null;
  two_factor_recovery_hashes: string[] | null;
};

export default async function SecurityPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { data } = await supabaseServer
    .from("users")
    .select(
      "phone, two_factor_phone, two_factor_method, sms_code_expires_at, two_factor_enabled, totp_secret_enc, two_factor_enrolled_at, two_factor_recovery_hashes"
    )
    .eq("id", user.id)
    .maybeSingle();

  const row = (data as TotpRow | null) ?? null;
  const enabled = row?.two_factor_enabled === true;
  const pendingSecret = !enabled && row?.totp_secret_enc ? decryptSecret(row.totp_secret_enc) : null;

  const qrDataUrl = pendingSecret
    ? await QRCode.toDataURL(otpauthUrl(user.email, pendingSecret), { margin: 1, width: 220 })
    : null;

  const smsPending =
    !enabled &&
    !!row?.two_factor_phone &&
    codeStillValid(row.sms_code_expires_at ?? null);

  const codesLeft = row?.two_factor_recovery_hashes?.length ?? 0;

  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-[#174734]">Sign-in security</h1>
        <p className="mt-1 text-sm text-[#6b705c]">
          Two-step sign-in asks for a 6-digit code from your phone in
          addition to your password, so a stolen password alone cannot open the
          CRM.
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-[#e7e2d5] bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold text-[#174734]">Two-step sign-in</p>
          <span
            className={`rounded-full px-2 py-1 text-xs font-bold ${
              enabled ? "bg-green-100 text-green-700" : "bg-[#f0ead9] text-[#9c7a20]"
            }`}
          >
            {enabled ? "On" : "Off"}
          </span>
        </div>

        {enabled && (
          <div className="space-y-5">
            <p className="text-sm text-[#6b705c]">
              {row?.two_factor_method === "sms"
                ? `Codes are texted to ${maskPhone(row.two_factor_phone)}.`
                : "Codes come from your authenticator app."}{" "}
              {codesLeft} recovery code{codesLeft === 1 ? "" : "s"} left.
              {codesLeft <= 2 && " Make new ones soon."}
            </p>
            {row?.two_factor_method === "sms" && <SendSecurityCodeForm />}
            <RegenerateCodesForm />
            <div className="border-t border-[#e7e2d5] pt-4">
              <DisableForm />
            </div>
          </div>
        )}

        {!enabled && !pendingSecret && (
          <div className="space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-bold text-[#174734]">Option 1: texted code</p>
              <p className="text-sm text-[#6b705c]">
                Each time you sign in we text a 6-digit code to your phone.
                Nothing to install.
              </p>
              <SmsStartForm
                defaultPhone={row?.two_factor_phone ?? row?.phone ?? ""}
                resend={smsPending}
              />
              {smsPending && <SmsConfirmForm />}
            </div>

            <div className="space-y-3 border-t border-[#e7e2d5] pt-5">
              <p className="text-sm font-bold text-[#174734]">
                Option 2: authenticator app
              </p>
              <p className="text-sm text-[#6b705c]">
                A code from Google Authenticator, Authy or 1Password. Works
                without cell service and is harder to intercept than a text.
              </p>
              <StartSetupButton />
            </div>
          </div>
        )}

        {!enabled && pendingSecret && qrDataUrl && (
          <div className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-[#6b705c]">
              <li>Open your authenticator app and add a new account.</li>
              <li>Scan this code (or type the key under it).</li>
              <li>Enter the 6-digit code the app shows to finish.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="Authenticator setup QR code" width={220} height={220} />
            <p className="break-all font-mono text-xs text-[#6b705c]">
              Key: {pendingSecret}
            </p>
            <ConfirmSetupForm />
          </div>
        )}
      </section>
    </main>
  );
}
