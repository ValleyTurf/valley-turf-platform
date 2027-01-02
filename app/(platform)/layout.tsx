import type { ReactNode } from "react";
import Sidebar from "@/app/components/layout/Sidebar";
import ServiceWorkerRegister from "@/app/components/ServiceWorkerRegister";
import { AppIconBadge } from "@/app/components/UnreadBadge";
import InstallPrompt from "@/app/components/InstallPrompt";
import OfflineSync from "@/app/components/OfflineSync";
import PushResync from "@/app/components/PushResync";
import TopSearchBar from "@/app/components/TopSearchBar";
import WebVitalsReporter from "@/app/components/WebVitalsReporter";
import AccessProvider from "@/app/components/AccessProvider";
import { getAccess } from "@/lib/access";
import { theirCustomerIds } from "@/lib/theirCustomers";
import { getUnreadMessageCount } from "@/lib/contactHistory";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  // Powers the "Messages" badge. Not awaited: the page is sent without
  // waiting for it and the badge fills in (UnreadBadge.tsx).
  const unreadCount = getUnreadMessageCount().catch(() => 0);

  // proxy.ts has already checked that this page is open to them.
  const { user, access, can } = await getAccess();
  // Only matters to someone who can't look up or text everyone.
  const theirs = user && !(can("customers_all") && can("messages_send")) ? [...(await theirCustomerIds(user.id))] : [];

  return (
    <AccessProvider role={user?.role ?? null} on={[...access]} theirs={theirs}>
      <div className="crm-font flex min-h-screen flex-col bg-[#f5f4ef] md:flex-row">
        <ServiceWorkerRegister />
        <AppIconBadge countPromise={unreadCount} />
        <InstallPrompt />
        {user && <OfflineSync userId={user.id} />}
        {user && <PushResync userId={user.id} />}

        <Sidebar user={user} access={[...access]} unreadCount={unreadCount} />

        <div className="min-w-0 flex-1">
          {/* Global customer search -- sticky so it's reachable from any
            page without scrolling back up. Suggestions come from
            /api/customers/search; picking one jumps straight to that
            customer's page (see CustomerTypeahead's navigateOnSelect). */}
          {can("customers") && <TopSearchBar />}
          <WebVitalsReporter app="crm" />

          {children}
        </div>
      </div>
    </AccessProvider>
  );
}
