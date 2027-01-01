export const dynamic = "force-dynamic";
export const revalidate = 0;

// Part of Marketing Analytics now. Kept here for old links and for anyone
// allowed to see where customers come from but not revenue.
import { redirect } from "next/navigation";
import { PageHeader, PageShell } from "@/app/components/ui";
import { getCurrentUser } from "@/lib/currentUser";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import FoundYou from "../../revenue/marketing-return/FoundYou";

export default async function ReferralSourcesPage() {
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  if (user && isPathAllowedForRole("/revenue/marketing-return", user.role, permissions)) redirect("/revenue/marketing-return");

  return (
    <PageShell>
      <PageHeader kicker="Marketing" title="How Customers Found You" />
      <FoundYou />
    </PageShell>
  );
}
