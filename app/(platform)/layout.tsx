import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Sidebar from "@/app/components/layout/Sidebar";
import ServiceWorkerRegister from "@/app/components/ServiceWorkerRegister";
import InstallPrompt from "@/app/components/InstallPrompt";
import OfflineSync from "@/app/components/OfflineSync";
import PushResync from "@/app/components/PushResync";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { SearchIcon } from "@/app/components/icons";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import { getUnreadMessageCount } from "@/lib/contactHistory";

export default async function PlatformLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [user, permissions, headerList, unreadMessageCount] = await Promise.all([
    getCurrentUser(),
    getRolePermissions(),
    headers(),
    // Powers the "Messages" nav badge -- cheap indexed count query (see
    // migration 057's partial index), fine to run on every platform page
    // load alongside the permission checks this layout already does.
    getUnreadMessageCount(),
  ]);

  // proxy.ts (Edge-like runtime, can't talk to Supabase) only checks
  // whether a session exists — the actual role/section permission gate
  // happens here instead, in a real Node.js server component, using the
  // x-pathname header proxy.ts sets on every request.
  if (user && user.role !== "admin") {
    const pathname = headerList.get("x-pathname");

    if (pathname && !isPathAllowedForRole(pathname, user.role, permissions)) {
      // Not /dashboard — that's now behind general_access, which staff
      // don't have by default (see lib/permissionRules.ts). Redirecting
      // a blocked request to another blocked page would loop forever.
      // My Day has no entry in any gated prefix list, so it's always a
      // safe landing spot for every role.
      redirect("/my-day");
    }
  }

  return (
    <div className="crm-font flex min-h-screen flex-col bg-[#f5f4ef] md:flex-row">
      <ServiceWorkerRegister unreadMessageCount={unreadMessageCount} />
      <InstallPrompt />
      {user && <OfflineSync userId={user.id} />}
      {user && <PushResync userId={user.id} />}

      <Sidebar
        user={user}
        permissions={permissions}
        unreadMessageCount={unreadMessageCount}
      />

      <div className="min-w-0 flex-1">
        {/* Global customer search -- sticky so it's reachable from any
            page without scrolling back up. Suggestions come from
            /api/customers/search; picking one jumps straight to that
            customer's page (see CustomerTypeahead's navigateOnSelect). */}
        <div className="sticky top-0 z-30 border-b border-[#e7e2d5] bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="relative max-w-sm">
          <SearchIcon
            size={16}
            className="pointer-events-none absolute left-3 top-[11px] z-10 text-[#8b8d82]"
          />
          <CustomerTypeahead
            placeholder="Search customers..."
            navigateOnSelect
            inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white py-2 pl-9 pr-4 text-sm text-[#174734] outline-none transition placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
          />
          </div>
        </div>

        {children}
      </div>
    </div>
  );
}
