export const dynamic = "force-dynamic";
export const revalidate = 0;

// Public "leave a tip for your crew" page, linked from the autopay receipt
// text and email. Autopay customers are charged automatically and never see
// the Pay Now page, which is where tipping normally happens.
import { firstNameToUse } from "@/lib/greeting";
import type { ReactNode } from "react";
import { supabaseServer } from "@/lib/supabase-server";
import { getBusiness } from "@/lib/business";
import { TIP_PRESETS_DOLLARS } from "@/lib/tipLogic";
import { startTip } from "./actions";

function Shell({ businessName, children }: { businessName: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-10 text-[#174734] sm:px-6">
      <div className="mx-auto max-w-md">
        <p className="text-center text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
          {businessName}
        </p>
        {children}
      </div>
    </main>
  );
}

export default async function TipPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ thanks?: string; error?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const biz = await getBusiness();

  const { data: invoice } = await supabaseServer
    .from("invoices")
    .select("invoice_number, customer_name, status")
    .eq("public_token", token)
    .maybeSingle();

  if (!invoice || invoice.status === "void" || invoice.status === "draft") {
    return (
      <Shell businessName={biz.name}>
        <div className="mt-6 rounded-3xl bg-white p-6 text-center shadow">
          <p className="font-semibold">This link doesn&apos;t match an invoice we have on file.</p>
        </div>
      </Shell>
    );
  }

  if (query.thanks) {
    return (
      <Shell businessName={biz.name}>
        <div className="mt-6 rounded-3xl bg-white p-6 text-center shadow">
          <p className="text-4xl">🙌</p>
          <h1 className="mt-2 text-2xl font-bold">Thank you!</h1>
          <p className="mt-2 text-[#6b705c]">Your tip goes to the crew who took care of your turf.</p>
        </div>
      </Shell>
    );
  }

  const firstName = firstNameToUse(invoice.customer_name as string | null);
  const action = startTip.bind(null, token);

  return (
    <Shell businessName={biz.name}>
      <div className="mt-6 rounded-3xl bg-white p-6 shadow">
        <h1 className="text-2xl font-bold">Thank your crew{firstName ? `, ${firstName}` : ""}?</h1>
        <p className="mt-2 text-sm text-[#6b705c]">
          Your invoice {invoice.invoice_number as string} is already paid. If you&apos;d like to leave a tip
          for the crew, pick an amount. It is completely optional.
        </p>

        {query.error && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{query.error}</p>
        )}

        <form action={action} className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {TIP_PRESETS_DOLLARS.map((dollars) => (
              <button
                key={dollars}
                type="submit"
                name="preset"
                value={String(dollars)}
                className="rounded-xl border border-[#174734] py-3 text-lg font-bold transition hover:bg-[#f7f6f1]"
              >
                ${dollars}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="custom" className="text-sm font-semibold text-[#6b705c]">
              Or another amount
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="custom"
                name="custom"
                inputMode="decimal"
                placeholder="$"
                className="min-w-0 flex-1 rounded-xl border border-[#d8d3c6] px-3 py-2.5"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#174734] px-5 py-2.5 font-bold text-white transition hover:bg-[#226246]"
              >
                Tip
              </button>
            </div>
          </div>
        </form>

        <p className="mt-4 text-xs text-[#9c9887]">You&apos;ll pay securely through Stripe on the next screen.</p>
      </div>
    </Shell>
  );
}
