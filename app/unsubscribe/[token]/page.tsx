export const dynamic = "force-dynamic";

// Where the link in a campaign email lands. One button, because some mail
// apps open every link to check it.
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { readUnsubscribeToken, stopPromotions } from "@/lib/unsubscribe";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

async function unsubscribe(token: string) {
  "use server";
  const ok = await stopPromotions(token);
  redirect(`/unsubscribe/${token}?done=${ok ? "1" : "0"}`);
}

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const [{ token }, { done }] = await Promise.all([params, searchParams]);
  const known = readUnsubscribeToken(token) !== null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f4ef] px-4 text-[#174734]">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#9c7a20]">Valley Turf Revival</p>
        {!known || done === "0" ? (
          <>
            <h1 className="mt-4 text-2xl font-bold">That didn&apos;t work</h1>
            <p className="mt-3 text-[#6b705c]">
              Call or text us at{" "}
              <a href="tel:4803314596" className="font-semibold text-[#174734] underline">
                (480) 331-4596
              </a>{" "}
              and we&apos;ll take you off the list.
            </p>
          </>
        ) : done === "1" ? (
          <>
            <h1 className="mt-4 text-2xl font-bold">You&apos;re unsubscribed</h1>
            <p className="mt-3 text-[#6b705c]">No more offers or news from us.</p>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-2xl font-bold">Stop offers and news?</h1>
            <p className="mt-3 text-[#6b705c]">You&apos;ll still get anything about your own visits and invoices.</p>
            <form action={unsubscribe.bind(null, token)} className="mt-6">
              <button className="w-full rounded-xl bg-[#174734] px-5 py-3 font-bold text-white transition hover:bg-[#226246]">
                Unsubscribe
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
