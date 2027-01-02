import LinkTiles, { type LinkTile } from "@/app/components/LinkTiles";
import { getAccess } from "@/lib/access";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const settingsSections: LinkTile[] = [
  {
    title: "Team",
    description: "Logins and roles. Add or remove people and reset passwords.",
    href: "/team",
    icon: "users",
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
  },
  {
    title: "Autopay",
    description: "Who has autopay on, saved a card but left it off, or didn't finish.",
    href: "/settings/autopay",
    icon: "credit-card",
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
  },
  {
    title: "System Health",
    description: "Checks that data is complete, costs add up, and syncs are fresh.",
    href: "/health",
    icon: "stethoscope",
  },
  {
    title: "Audit Log",
    description: "Who added, changed or deleted what, and when.",
    href: "/audit",
    icon: "scroll-text",
  },
  {
    title: "Customer Emails",
    description: "Brings in Gmail messages to and from customers, and nothing else.",
    href: "/settings/customer-emails",
    icon: "mail",
  },
  {
    title: "Data Backup",
    description: "The Sunday backup, your Google Drive copy, and a download any time.",
    href: "/settings/backup",
    icon: "save",
  },
];

export default async function SettingsPage() {
  const { canOpen } = await getAccess();
  const visibleSections = settingsSections.filter((section) => canOpen(section.href));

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
