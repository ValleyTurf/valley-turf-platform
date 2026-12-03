export const dynamic = "force-dynamic";
export const revalidate = 0;

// Customer portal self-serve autopay management -- the "recommended"
// enrollment path from the autopay scoping decision (the other path,
// a staff-shared link for customers who won't use the portal, lives at
// app/autopay/[token]).
import { methodLabel } from "@/lib/paymentMethodLabel";
import { redirect } from "next/navigation";
import { getCurrentPortalUser } from "@/lib/currentPortalUser";
import { getPaymentMethodByClientId } from "@/lib/autopay";
import { PortalShell } from "../PortalShell";
import {
  startPortalAutopaySetup,
  disablePortalAutopay,
  enablePortalAutopay,
} from "./actions";

export default async function PortalAutopayPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; error?: string }>;
}) {
  const customer = await getCurrentPortalUser();

  if (!customer) {
    redirect("/portal/login");
  }

  const { setup, error } = await searchParams;
  const paymentMethod = await getPaymentMethodByClientId(customer.jobberClientId);
  const hasCard = Boolean(paymentMethod?.stripePaymentMethodId);

  return (
    <PortalShell activeHref="/portal/autopay" customerName={customer.name}>
      <section className="rounded-3xl bg-white p-6 shadow">
        <h2 className="text-lg font-bold">Autopay</h2>
        <p className="mt-1 text-sm text-[#6b705c]">
          Save a card or a bank account and we&apos;ll pay new invoices from
          it automatically -- no more remembering to pay. If you have an
          unpaid invoice right now, it will be paid from it once it&apos;s
          saved. Bank payments take a few business days to clear. You can
          turn this off any time.
        </p>

        {setup === "1" && (
          <p className="mt-4 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-800">
            Saved! It may take a minute to show below. If your bank asks you
            to confirm the account with two small deposits, autopay turns on
            once you have confirmed them.
          </p>
        )}

        {error && (
          <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}

        <div className="mt-5 rounded-2xl border border-[#e7e2d5] p-4">
          {hasCard ? (
            <>
              <p className="font-bold">
                {methodLabel(
                  paymentMethod?.methodType,
                  paymentMethod?.cardBrand,
                  paymentMethod?.cardLast4 ?? "----"
                )}
              </p>
              <p className="mt-1 text-sm text-[#6b705c]">
                Autopay is currently{" "}
                <span
                  className={
                    paymentMethod?.autopayEnabled
                      ? "font-semibold text-green-700"
                      : "font-semibold text-[#9c7a20]"
                  }
                >
                  {paymentMethod?.autopayEnabled ? "on" : "off"}
                </span>
                .
              </p>

              <div className="mt-4 flex flex-wrap gap-3">
                {paymentMethod?.autopayEnabled ? (
                  <form action={disablePortalAutopay}>
                    <button
                      type="submit"
                      className="rounded-xl border border-[#d8d3c6] bg-white px-4 py-2 text-sm font-bold text-[#6b705c] transition hover:border-[#d4af37]"
                    >
                      Turn off autopay
                    </button>
                  </form>
                ) : (
                  <form action={enablePortalAutopay}>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
                    >
                      Turn on autopay
                    </button>
                  </form>
                )}

                <form action={startPortalAutopaySetup}>
                  <button
                    type="submit"
                    className="rounded-xl border border-[#d8d3c6] bg-white px-4 py-2 text-sm font-bold text-[#6b705c] transition hover:border-[#d4af37]"
                  >
                    Change card or bank
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-[#6b705c]">
                No card or bank account on file yet.
              </p>
              <form action={startPortalAutopaySetup} className="mt-4">
                <button
                  type="submit"
                  className="rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246]"
                >
                  Add a card or bank account &amp; enable autopay
                </button>
              </form>
            </>
          )}
        </div>

        <p className="mt-4 text-xs text-[#9c9990]">
          Card and bank details are handled entirely by Stripe -- we never
          see or store your card or account number.
        </p>
      </section>
    </PortalShell>
  );
}
