import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Sidebar from "@/app/components/layout/Sidebar";
import ServiceWorkerRegister from "@/app/components/ServiceWorkerRegister";
import { AppIconBadge } from "@/app/components/UnreadBadge";
import InstallPrompt from "@/app/components/InstallPrompt";
import OfflineSync from "@/app/components/OfflineSync";
import PushResync from "@/app/components/PushResync";
import TopSearchBar from "@/app/components/TopSearchBar";
import WebVitalsReporter from "@/app/components/WebVitalsReporter";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import { getUnreadMessageCount } from "@/lib/contactHistory";

export default async function PlatformLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Powers the "Messages" badge. Not awaited: the page is sent without
  // waiting for it and the badge fills in (UnreadBadge.tsx).
  const unreadCount = getUnreadMessageCount().catch(() => 0);

  const [user, permissions, headerList] = await Promise.all([
    getCurrentUser(),
    getRolePermissions(),
    headers(),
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
      <ServiceWorkerRegister />
      <AppIconBadge countPromise={unreadCount} />
      <InstallPrompt />
      {user && <OfflineSync userId={user.id} />}
      {user && <PushResync userId={user.id} />}

      <Sidebar
        user={user}
        permissions={permissions}
        unreadCount={unreadCount}
      />

      <div className="min-w-0 flex-1">
        {/* Global customer search -- sticky so it's reachable from any
            page without scrolling back up. Suggestions come from
            /api/customers/search; picking one jumps straight to that
            customer's page (see CustomerTypeahead's navigateOnSelect). */}
        <TopSearchBar />
        <WebVitalsReporter app="crm" />

        {children}
      </div>
    </div>
  );
}
