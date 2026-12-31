// Shared visual shell + nav for every /portal/* page. Plain server-safe
// function (not a page itself) — same "Shell" pattern app/q/[token]/page.tsx
// uses, just with a nav bar since the portal has multiple pages instead
// of one single-purpose link.
import Link from "@/app/components/Link";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/portal", label: "Home" },
  { href: "/portal/visits", label: "Visits" },
  { href: "/portal/billing", label: "Billing" },
  { href: "/portal/messages", label: "Messages" },
  { href: "/portal/account", label: "My Info" },
];

export function PortalShell({
  children,
  activeHref,
  customerName,
}: {
  children: ReactNode;
  activeHref?: string;
  customerName?: string | null;
}) {
  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-8 text-[#174734] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] sm:text-sm sm:tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival
            </p>
            <h1 className="mt-1 text-2xl font-bold">
              {customerName ? `Welcome, ${customerName}` : "Customer Portal"}
            </h1>
          </div>

          {customerName ? (
            <form action="/portal/logout" method="POST">
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap py-1 text-sm font-semibold text-[#6b705c] underline-offset-2 hover:underline"
              >
                Sign out
              </button>
            </form>
          ) : null}
        </div>

        {customerName ? (
          <nav className="mt-5 flex gap-1 rounded-2xl bg-white p-1 shadow">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={activeHref === item.href ? "page" : undefined}
                className={`flex-auto whitespace-nowrap rounded-xl px-1.5 py-2.5 text-center text-[13px] font-bold transition sm:px-4 sm:text-sm ${
                  activeHref === item.href
                    ? "bg-[#174734] text-white"
                    : "text-[#174734] hover:bg-[#f5f4ef]"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}

        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
