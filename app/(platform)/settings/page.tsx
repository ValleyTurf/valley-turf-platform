import LinkTiles, { type LinkTile } from "@/app/components/LinkTiles";
import { getCurrentUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Admin-only sections stay hidden from managers even though they can open
// this page. They aren't part of the editable role_permissions table.
type SettingsSection = LinkTile & { adminOnly?: boolean };

const settingsSections: SettingsSection[] = [
  {
    title: "Team",
    description: "Logins and roles. Add or remove people and reset passwords.",
    href: "/team",
    icon: "users",
    adminOnly: true,
  },
  {
    title: "Sign-in Security",
    description: "Two-step sign-in for your own login, with a 6-digit app code.",
    href: "/security",
    icon: "shield-check",
  },
  {
    title: "Permissions",
    description: "Which features Manager and Staff logins can see.",
    href: "/settings/permissions",
    icon: "lock",
    adminOnly: true,
  },
  {
    title: "Bank Feed",
    description: "Your bank connections, which pull expenses in automatically.",
    href: "/settings/bank-feed",
    icon: "landmark",
  },
  {
    title: "Business Details",
    description: "Name, phone, website and who signs quotes, used on everything customers get.",
    href: "/settings/business",
    icon: "tag",
    adminOnly: true,
  },
  {
    title: "Autopay",
    description: "Who has autopay on, saved a card but left it off, or didn't finish.",
    href: "/settings/autopay",
    icon: "credit-card",
  },
  {
    title: "Referral Sources",
    description: "The \"How did you hear about us?\" choices for new customers.",
    href: "/settings/referral-sources",
    icon: "megaphone",
  },
  {
    title: "Website Reviews",
    description: "Which Google reviews show on the website, and in what order.",
    href: "/settings/website-reviews",
    icon: "star",
  },
  {
    title: "Schedule Colors",
    description: "The color each service type shows as on the Schedule.",
    href: "/settings/schedule-colors",
    icon: "palette",
  },
  {
    title: "Notifications",
    description: "Automatic visit reminders and review requests, by text and email.",
    href: "/settings/notifications",
    icon: "bell",
    adminOnly: true,
  },
  {
    title: "System Health",
    description: "Checks that data is complete, costs add up, and syncs are fresh.",
    href: "/health",
    icon: "stethoscope",
  },
  {
    title: "Customer Emails",
    description: "Brings in Gmail messages to and from customers, and nothing else.",
    href: "/settings/customer-emails",
    icon: "mail",
    adminOnly: true,
  },
  {
    title: "Jobber History",
    description: "Old Jobber texts, emails, invoices and quotes, loaded onto each customer.",
    href: "/settings/jobber-messages",
    icon: "message-square",
    adminOnly: true,
  },
  {
    title: "Data Backup",
    description: "The Sunday backup, your Google Drive copy, and a download any time.",
    href: "/settings/backup",
    icon: "save",
    adminOnly: true,
  },
];

export default async function SettingsPage() {
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";

  const visibleSections = settingsSections.filter(
    (section) => !section.adminOnly || isAdmin
  );

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Operations</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Settings</h1>
        <LinkTiles tiles={visibleSections} />
      </div>
    </main>
  );
}
