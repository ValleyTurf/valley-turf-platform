export const dynamic = "force-dynamic";
export const revalidate = 0;

// Single landing spot for every report in the app -- previously each of
// these had its own top-level Sidebar line, spread across the Financial,
// Customers, Operations, and Marketing groups. Consolidated here so the
// sidebar reads as "sections" again instead of a flat list of reports.
//
// Each card's visibility is still governed by the exact same gate as
// visiting its URL directly (isPathAllowedForRole against the real
// href) -- this page doesn't invent a new permission model, it just
// stops making the user hunt across four sidebar groups for reports
// they already have access to. See hasAnyReportAccess in
// lib/permissionRules.ts for how the Sidebar decides whether to even
// show the "Reports" link itself.
import Link from "@/app/components/Link";
import { ICONS, type IconName } from "@/app/components/icons";

function ReportIcon({ name }: { name: IconName }) {
  const Icon = ICONS[name];
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eef4ee] text-[#174734]">
      <Icon size={18} strokeWidth={1.75} />
    </span>
  );
}
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";

type ReportCard = {
  title: string;
  description: string;
  href: string;
  icon: IconName;
};

const REPORT_CARDS: ReportCard[] = [
  {
    title: "Transactions",
    description:
      "Every payment, with tips and processing fees broken out.",
    href: "/transactions",
    icon: "credit-card",
  },
  {
    title: "Invoices",
    description:
      "Every invoice, its payment status, and a way to create new ones.",
    href: "/invoices",
    icon: "receipt",
  },
  {
    title: "Profit & Loss",
    description:
      "Revenue minus fixed overhead minus logged expenses, by month.",
    href: "/revenue/profit-loss",
    icon: "notebook-pen",
  },
  {
    title: "Job Costing Analytics",
    description:
      "Profit by service category for any date range, with a per-job drill-down.",
    href: "/job-costing-analytics",
    icon: "trending-up",
  },
  {
    title: "Recurring Revenue",
    description:
      "Current MRR, plus new and lost recurring revenue by month.",
    href: "/revenue/recurring",
    icon: "repeat",
  },
  {
    title: "Seasonal Trends",
    description:
      "Year-over-year and month-over-month performance by service category.",
    href: "/job-costing-analytics/trends",
    icon: "chart-line",
  },
  {
    title: "Visits",
    description:
      "Every completed visit, with its revenue and service category.",
    href: "/visits",
    icon: "calendar-check",
  },
  {
    title: "Profitability Alerts",
    description:
      "Jobs and customers whose margins have slipped below target.",
    href: "/alerts",
    icon: "bell",
  },
  {
    title: "Team Performance",
    description:
      "Avg time per visit and tips per crew member, for any date range.",
    href: "/reports/team-performance",
    icon: "users",
  },
  {
    title: "Timecards",
    description: "Payroll hours, tips, and pay totals by pay period.",
    href: "/timecards",
    icon: "clock",
  },
  {
    title: "Marketing Analytics",
    description: "Campaign scan and engagement performance.",
    href: "/analytics",
    icon: "megaphone",
  },
  {
    title: "Referral Sources",
    description:
      "Where customers say they heard about us, plus who's referring the most.",
    href: "/reports/referrals",
    icon: "gift",
  },
  {
    title: "Customer Reviews",
    description:
      "Every star rating customers have left after a visit.",
    href: "/reports/reviews",
    icon: "star",
  },
  {
    title: "Cash Flow Forecast",
    description:
      "A 9-week forecast of cash coming in and going out.",
    href: "/revenue/cash-flow",
    icon: "wallet",
  },
  {
    title: "Year-End Books",
    description:
      "Balance sheet, owner draws and equipment, ready for the accountant.",
    href: "/revenue/year-end",
    icon: "landmark",
  },
  {
    title: "CFO Memo",
    description:
      "A plain-English monthly memo: what changed, cash, and three things to do.",
    href: "/revenue/cfo-memo",
    icon: "file-text",
  },
  {
    title: "What-If Planner",
    description:
      "See what a new hire, truck or service does to monthly profit and cash.",
    href: "/revenue/what-if",
    icon: "calculator",
  },
  {
    title: "Stripe Payouts",
    description: "What's on the way to the bank, what's still clearing, and when it lands.",
    href: "/revenue/payouts",
    icon: "landmark",
  },
  {
    title: "How We're Showing Up",
    description: "Are more people finding you? Maps, search, leads and reviews in one place.",
    href: "/reports/showing-up",
    icon: "trending-up",
  },
  {
    title: "Website & Speed",
    description: "Website visitors, quote requests, and how fast the website and CRM load.",
    href: "/reports/website",
    icon: "activity",
  },
  {
    title: "Map Rankings",
    description: "Where you come up on Google Maps, spot by spot, and who ranks ahead of you.",
    href: "/reports/map-rankings",
    icon: "map",
  },
];

export default async function ReportsPage() {
  const [user, permissions] = await Promise.all([
    getCurrentUser(),
    getRolePermissions(),
  ]);

  const role = user?.role ?? "staff";

  const visibleCards = REPORT_CARDS.filter((card) =>
    isPathAllowedForRole(card.href, role, permissions)
  );

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
          Reports
        </p>

        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Reports</h1>

        {visibleCards.length === 0 ? (
          <section className="mt-8 rounded-2xl bg-white p-5 shadow">
            <p className="text-sm text-[#6b705c]">
              You don&apos;t currently have access to any reports. Ask an
              admin to grant access under Settings → Permissions.
            </p>
          </section>
        ) : (
          <section className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-3">
            {visibleCards.map((card) => (
              <Link
                key={card.href}
                href={card.href}
                className="rounded-2xl bg-white p-4 shadow transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <h2 className="flex items-center gap-2.5 font-bold leading-tight">
                  <ReportIcon name={card.icon} />
                  {card.title}
                </h2>

                <p className="mt-2 text-sm text-[#6b705c]">
                  {card.description}
                </p>
              </Link>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
