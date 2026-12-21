import Link from "next/link";
import { TileIcon } from "@/app/components/ui";
import type { IconName } from "@/app/components/icons";
import { getCurrentUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SettingsSection = {
  title: string;
  description: string;
  href: string;
  icon: IconName;
  status: string;
  external?: boolean;
  // Structurally admin-only sections (Team, Data Backup) that stay
  // hidden from managers even though they can otherwise view this page —
  // these aren't part of the editable role_permissions table.
  adminOnly?: boolean;
};

const settingsSections: SettingsSection[] = [
  {
    title: "Team",
    description:
      "Manage individual logins, roles, and access. Add or remove team members and reset passwords.",
    href: "/team",
    icon: "users",
    status: "Manage",
    adminOnly: true,
  },
  {
    title: "Sign-in Security",
    description:
      "Turn on two-step sign-in for your own login: a 6-digit code from an authenticator app in addition to your password.",
    href: "/security",
    icon: "shield-check",
    status: "Set up",
  },
  {
    title: "Permissions",
    description:
      "Control which feature groups Manager and Staff logins can see.",
    href: "/settings/permissions",
    icon: "lock",
    status: "Manage",
    adminOnly: true,
  },
  {
    title: "Jobber Sync",
    description:
      "Monitor Jobber synchronization, run manual syncs, review webhook activity, and manage automated data updates.",
    href: "/settings/jobber",
    icon: "refresh-cw",
    status: "Connected",
  },
  {
    title: "Bank Feed",
    description:
      "Connect a bank account to pull in expenses automatically from 10/1/2026 forward, instead of typing them in by hand.",
    href: "/settings/bank-feed",
    icon: "landmark",
    status: "Connect",
  },
  {
    title: "Business Details",
    description:
      "The business name, phone number, website and who signs quotes. Used on every customer text, email and invoice.",
    href: "/settings/business",
    icon: "tag",
    status: "Edit",
    adminOnly: true,
  },
  {
    title: "Leaving Jobber",
    description:
      "What still depends on Jobber right now (customers invoiced there, unpaid Jobber invoices, payments, daily syncs) and whether it is safe to cancel.",
    href: "/settings/jobber-exit",
    icon: "door-open",
    status: "Check",
  },
  {
    title: "Autopay",
    description:
      "See every customer who's turned on native autopay, saved a card but left it off, or started enrollment without finishing.",
    href: "/settings/autopay",
    icon: "credit-card",
    status: "View",
  },
  {
    title: "Referral Sources",
    description:
      "Manage the \"How did you hear about us?\" options on the New Customer form and each customer's Property Profile -- add a new one any time, no code change needed.",
    href: "/settings/referral-sources",
    icon: "megaphone",
    status: "Manage",
  },
  {
    title: "Website Reviews",
    description:
      "Pick which Google reviews show on valleyturfrevival.com and in what order.",
    href: "/settings/website-reviews",
    icon: "star",
    status: "Manage",
  },
  {
    title: "Schedule Colors",
    description:
      "Manage which color each service type shows as on the Schedule -- add, recolor, reorder, or remove a rule any time, no code change needed.",
    href: "/settings/schedule-colors",
    icon: "palette",
    status: "Manage",
  },
  {
    title: "Notifications",
    description:
      "Configure automated pre-visit text/email reminders and (once ready) review request messages.",
    href: "/settings/notifications",
    icon: "bell",
    status: "Manage",
    adminOnly: true,
  },
  {
    title: "System Health",
    description:
      "Diagnostic checks on synced data — subject/status field integrity, cost snapshot accuracy, and sync freshness.",
    href: "/health",
    icon: "stethoscope",
    status: "Monitor",
  },
  {
    title: "Data Backup",
    description:
      "A backup also saves and emails you a link automatically every Sunday (newest 8 kept). Use this to download one right now: a ZIP of CSV files covering customers, invoices, expenses, job costing data, and everything else that only lives here.",
    href: "/api/backup/export",
    icon: "save",
    status: "Download",
    external: true,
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
    <main
      className="px-4 py-6 sm:p-8"
      style={{
        minHeight: "100vh",
        background: "#f8fafc",
      }}
    >
      <div
        style={{
          maxWidth: "1200px",
          margin: "0 auto",
        }}
      >
        <div
          style={{
            marginBottom: "32px",
          }}
        >
          <h1
            style={{
              margin: "0 0 8px",
              fontSize: "32px",
              color: "#0f172a",
            }}
          >
            Settings
          </h1>

          <p
            style={{
              margin: 0,
              color: "#64748b",
              fontSize: "16px",
            }}
          >
            Manage integrations and system configuration for the Valley Turf
            Revival business platform.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSections.map((section) => {
            const CardTag = section.external ? "a" : Link;

            return (
            <CardTag
              key={section.href}
              href={section.href}
              style={{
                display: "block",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "20px",
                padding: "20px",
                textDecoration: "none",
                boxShadow:
                  "0 1px 3px rgba(15, 23, 42, 0.05)",
                transition:
                  "transform 0.15s ease, box-shadow 0.15s ease",
              }}
            >
              <TileIcon name={section.icon} />

              <h2
                style={{
                  margin: "10px 0 0",
                  color: "#0f172a",
                  fontSize: "17px",
                }}
              >
                {section.title}
              </h2>

              <p
                style={{
                  margin: "4px 0 0",
                  color: "#64748b",
                  fontSize: "13px",
                  lineHeight: 1.5,
                }}
              >
                {section.description}
              </p>

              <p
                style={{
                  margin: "12px 0 0",
                  color: "#174734",
                  fontSize: "13px",
                  fontWeight: 700,
                }}
              >
                {section.external ? "Download →" : "Open settings →"}
              </p>
            </CardTag>
            );
          })}
        </div>
      </div>
    </main>
  );
}
