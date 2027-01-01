"use client";

import Link from "@/app/components/Link";
import UnreadBadge from "@/app/components/UnreadBadge";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
// Deliberately from lib/permissionRules, NOT lib/permissions — this is a
// "use client" component, and lib/permissions.ts pulls in
// lib/supabase-server.ts (which calls createClient() at module scope).
// That would ship a Supabase client construction into the browser
// bundle with SUPABASE_SERVICE_ROLE_KEY undefined, crashing on load.
import {
  hasAnyReportAccess,
  isPathAllowedForRole,
  type RolePermissionsMap,
} from "@/lib/permissionRules";
import type { SessionUser } from "@/lib/auth";
import {
  ChevronDownIcon,
  CircleUserIcon,
  ICONS,
  LogOutIcon,
  MenuIcon,
  XIcon,
  type IconName,
} from "@/app/components/icons";

function NavIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  const Icon = ICONS[name];
  return <Icon size={size} strokeWidth={1.75} className="shrink-0" />;
}

type NavItem = {
  name: string;
  href: string;
  icon: IconName;
  // Where the link goes for someone who can't open `href`.
  orElse?: string;
};

const topLevelItems: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "house" },
  { name: "My Day", href: "/my-day", icon: "truck" },
  { name: "Messages", href: "/messages", icon: "message-square" },
  { name: "Schedule", href: "/schedule", icon: "calendar-days" },
  { name: "Timeclock", href: "/timeclock", icon: "clock" },
];

// Rendered on its own, below the collapsible groups and just above the
// account/logout links at the bottom of the nav — not gated by role (see
// the comment above visibleTopLevelItems), so it's just a plain NavItem
// rendered directly in the JSX rather than filtered through a list.
const knowledgeBaseItem: NavItem = {
  name: "Knowledge Base",
  href: "/knowledge-base",
  icon: "book-open",
};

// Render order below is deliberate: Jobs, Financial, Customers,
// Equipment, Marketing, and Operations last (day-to-day oversight plus
// the admin pages: Team, Audit Log, Settings, Permissions).
const groups: { title: string; icon: IconName; items: NavItem[] }[] = [
  {
    title: "Jobs",
    icon: "clipboard-list",
    items: [
      { name: "Leads", href: "/leads", icon: "target" },
      { name: "Quotes", href: "/quotes", icon: "file-text" },
      { name: "Jobs", href: "/jobs", icon: "briefcase" },
      { name: "Recurring Services", href: "/recurring-services", icon: "repeat" },
      { name: "Log Job Costs", href: "/job-costs", icon: "receipt" },
    ],
  },
  {
    // Combined "Job Costing" and "Financials" into a single Financial
    // section — Create Job moved out to Customers above. Transactions,
    // Visits, Job Costing Analytics, Invoices, Timecards, and Marketing Analytics used to
    // each get their own nav line (scattered across this group plus
    // Customers/Operations/Marketing below) -- they're now consolidated
    // onto the single Reports page instead, linked from here, so this
    // sidebar isn't nine lines deep just to list every report. Each is
    // still gated exactly as before at its own URL (see
    // lib/permissionRules.ts) -- Reports itself uses hasAnyReportAccess
    // rather than a section lookup, since it fronts pages from three
    // different permission sections plus a manager-plus-only one.
    title: "Financial",
    icon: "wallet",
    items: [
      { name: "Revenue", href: "/revenue", icon: "circle-dollar-sign" },
      { name: "Invoices & Payments", href: "/invoices", icon: "credit-card", orElse: "/transactions" },
      { name: "Reports", href: "/reports", icon: "chart-column" },
      { name: "Expenses", href: "/expenses", icon: "banknote" },
      { name: "Year-End Books", href: "/revenue/year-end", icon: "notebook-pen" },
    ],
  },
  {
    title: "Customers",
    icon: "users",
    items: [
      { name: "Customers", href: "/customers", icon: "users-round" },
      {
        name: "Customer Intelligence",
        href: "/customers/intelligence",
        icon: "brain",
      },
      { name: "Customer Map", href: "/map", icon: "map" },
    ],
  },
  {
    title: "Equipment",
    icon: "wrench",
    items: [
      { name: "Materials & Costs", href: "/materials", icon: "package" },
      { name: "Truck", href: "/equipment/truck", icon: "truck" },
    ],
  },
  {
    title: "Marketing",
    icon: "megaphone",
    items: [
      { name: "Links & QR", href: "/codes", icon: "qr-code" },
      { name: "Reviews", href: "/reports/reviews", icon: "star" },
      { name: "Photo Gallery", href: "/gallery", icon: "image" },
      { name: "Marketing Analytics", href: "/revenue/marketing-return", icon: "trending-up" },
    ],
  },
  {
    title: "Operations",
    icon: "activity",
    items: [
      { name: "Crew", href: "/crew-status", icon: "users" },
      { name: "Task List", href: "/tasks", icon: "list-checks" },
      // AI Copilot nav link intentionally removed — Ryan decided against
      // the ongoing Anthropic API cost for now. The page, API route, and
      // lib/copilotTools.ts are all still in the codebase and still work
      // (gated to manager+ in lib/permissionRules.ts); turning it back on
      // later is just re-adding this line plus setting ANTHROPIC_API_KEY.
      { name: "Team", href: "/team", icon: "user-cog" },
      { name: "Audit Log", href: "/audit", icon: "scroll-text" },
      { name: "Settings", href: "/settings", icon: "settings" },
      {
        name: "Permissions",
        href: "/settings/permissions",
        icon: "lock",
      },
    ],
  },
];

function isItemActive(pathname: string, href: string): boolean {
  if (href === "/customers") {
    return (
      pathname === "/customers" ||
      (pathname.startsWith("/customers/") &&
        !pathname.startsWith("/customers/intelligence"))
    );
  }

  // Permissions is a sub-page of Settings but has its own link, so only
  // one of the two should light up.
  if (href === "/settings") {
    return (
      pathname === "/settings" ||
      (pathname.startsWith("/settings/") &&
        !pathname.startsWith("/settings/permissions"))
    );
  }

  // Marketing Analytics lives under /revenue but has its own link, so
  // Revenue should not light up there.
  if (href === "/revenue") {
    return (
      pathname === "/revenue" ||
      (pathname.startsWith("/revenue/") &&
        !pathname.startsWith("/revenue/marketing-return") &&
        !pathname.startsWith("/revenue/payouts") &&
        !pathname.startsWith("/revenue/year-end"))
    );
  }

  // The bank account pages open from Expenses.
  if (href === "/reports" && pathname.startsWith("/reports/reviews")) return false;
  if ((href === "/invoices" || href === "/transactions") && (pathname.startsWith("/invoices") || pathname === "/transactions" || pathname === "/revenue/payouts")) return true;
  if (href === "/crew-status" && pathname === "/timecards/tips") return true;
  if (href === "/expenses" && pathname.startsWith("/reconciliation/")) return true;

  return pathname === href || pathname.startsWith(href + "/");
}

function groupContainsActiveItem(
  pathname: string,
  items: NavItem[]
): boolean {
  return items.some((item) => isItemActive(pathname, item.href));
}

export default function Sidebar({
  user,
  permissions,
  unreadCount,
}: {
  user: SessionUser | null;
  permissions: RolePermissionsMap;
  unreadCount: Promise<number>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Manager/staff never see nav links to pages their role can't reach —
  // keeps the sidebar honest about what they can actually use (the proxy
  // enforces the real gate; this just avoids dead-end links). Uses the
  // same section-permission logic as the server-side gate so the two
  // never drift.
  //
  // Applies to topLevelItems too, not just the collapsible groups below:
  // Dashboard/Schedule are gated by general_access same as anything else
  // now (see lib/permissionRules.ts) — My Day and Timeclock aren't in
  // any gated prefix list, so they pass this filter unconditionally and
  // stay visible to every role. Knowledge Base is rendered separately,
  // below the groups (see knowledgeBaseItem), and is likewise never
  // gated for viewing — only /knowledge-base/new (creating an article)
  // is manager+ only, via MANAGER_PLUS_PREFIXES.
  const visibleTopLevelItems = useMemo(() => {
    if (user?.role === "admin") {
      return topLevelItems;
    }

    const role = user?.role ?? "staff";

    return topLevelItems.filter((item) =>
      isPathAllowedForRole(item.href, role, permissions)
    );
  }, [user?.role, permissions]);

  const visibleGroups = useMemo(() => {
    if (user?.role === "admin") {
      return groups;
    }

    const role = user?.role ?? "staff";

    return groups
      .map((group) => ({
        ...group,
        items: group.items.map((item) => (item.orElse && !isPathAllowedForRole(item.href, role, permissions) ? { ...item, href: item.orElse } : item)).filter((item) =>
          // /reports has no section of its own in permissionRules.ts (its
          // cards are gated individually, against their real hrefs) --
          // without this special case the generic "no section means
          // visible to everyone" rule would show this link even to a role
          // with zero access to anything inside it.
          item.href === "/reports"
            ? hasAnyReportAccess(role, permissions)
            : isPathAllowedForRole(item.href, role, permissions)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [user?.role, permissions]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      groups.map((group) => [
        group.title,
        groupContainsActiveItem(pathname, group.items),
      ])
    )
  );

  // Close the mobile drawer automatically whenever the route changes, and
  // make sure whichever group contains the new active page is expanded.
  // Deliberately NOT a useEffect — this is React's own documented
  // pattern for "adjust state when a prop changes": a conditional
  // setState call during render, guarded by comparing against the
  // previous value held in state (see
  // https://react.dev/learn/you-might-not-need-an-effect
  // #adjusting-some-state-when-a-prop-changes). An effect would apply
  // the change one render late — the drawer would still be visible for
  // one frame after navigating, before the effect ran and closed it.
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setOpen(false);

    const activeGroup = groups.find((group) =>
      groupContainsActiveItem(pathname, group.items)
    );

    if (activeGroup && !openGroups[activeGroup.title]) {
      setOpenGroups({ ...openGroups, [activeGroup.title]: true });
    }
  }

  function toggleGroup(title: string) {
    setOpenGroups((current) => ({
      ...current,
      [title]: !current[title],
    }));
  }

  async function handleLogout() {
    // The saved offline copy of My Day (public/sw.js) holds the day's
    // customers and gate codes; it goes when the person signs out.
    try {
      if ("caches" in window) await caches.delete("vtr-pages-v1");
    } catch {
      // Nothing to clear, or the browser blocks it.
    }
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function linkClasses(active: boolean): string {
    return `flex items-center gap-3 rounded-xl px-4 py-2.5 text-[15px] transition ${
      active
        ? "bg-[#d4af37] font-semibold text-[#174734] shadow-sm"
        : "text-white/90 hover:bg-white/10 hover:text-white"
    }`;
  }

  return (
    <>
      {/* Mobile top bar — only visible below the md breakpoint */}
      <div className="sticky top-0 z-30 flex items-center justify-between bg-[#174734] px-4 py-3 text-white md:hidden">
        <span className="text-lg font-bold">Valley Turf Revival</span>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="rounded-lg p-2 hover:bg-white/10"
        >
          <MenuIcon size={24} />
        </button>
      </div>

      {/* Backdrop, only rendered while the mobile drawer is open */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        // Mobile: a fixed, full-viewport-height drawer with its own
        // scroll (overflow-y-auto), since it overlays the page rather
        // than sitting in its flow. Desktop (md:): explicitly undoes
        // both of those — no fixed height, no clipped overflow — so the
        // sidebar instead stretches to match the height of whichever
        // sibling (the page content) is taller, via the parent flex
        // row's default align-items: stretch ((platform)/layout.tsx).
        // It used to be pinned to exactly one viewport tall
        // (md:h-screen) with overflow-y-auto giving it its own separate
        // internal scrollbar for the nav once that filled up — so on any
        // page taller than one screen, the sidebar visually stopped
        // after the first viewport instead of running the full length
        // of the page like the user expected.
        className={`fixed inset-y-0 left-0 z-50 w-72 transform overflow-y-auto bg-[#174734] text-white transition-transform duration-200 ease-in-out md:relative md:inset-auto md:z-auto md:h-auto md:overflow-visible md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between border-b border-white/10 p-8">
          <div>
            <h1 className="text-2xl font-bold">Valley Turf Revival</h1>

            <p className="mt-1 text-sm text-green-100">Business Platform</p>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="rounded-lg p-1.5 hover:bg-white/10 md:hidden"
          >
            <XIcon size={22} />
          </button>
        </div>

        <nav className="space-y-1 p-4">
          {visibleTopLevelItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={linkClasses(isItemActive(pathname, item.href))}
            >
              <NavIcon name={item.icon} />
              <span>{item.name}</span>
              {item.href === "/messages" ? <UnreadBadge countPromise={unreadCount} className="ml-auto" /> : null}
            </Link>
          ))}

          <div className="pt-2" />

          {visibleGroups.map((group) => {
            const isOpen = Boolean(openGroups[group.title]);

            return (
              <div key={group.title}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left text-xs font-bold uppercase tracking-[0.12em] text-green-100/80 transition hover:bg-white/10 hover:text-white"
                  aria-expanded={isOpen}
                >
                  <span className="flex items-center gap-3">
                    <NavIcon name={group.icon} size={18} />
                    <span>{group.title}</span>
                    {!isOpen && group.items.some((item) => item.href === "/messages") ? (
                      <UnreadBadge countPromise={unreadCount} className="normal-case tracking-normal" />
                    ) : null}
                  </span>

                  <ChevronDownIcon
                    size={16}
                    className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {isOpen && (
                  <div className="ml-4 mt-1 space-y-1 border-l border-white/10 pl-3">
                    {group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={linkClasses(
                          isItemActive(pathname, item.href)
                        )}
                      >
                        <NavIcon name={item.icon} size={18} />
                        <span className="text-sm">{item.name}</span>
                        {item.href === "/messages" ? <UnreadBadge countPromise={unreadCount} className="ml-auto" /> : null}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <div className="pt-2" />

          <Link
            href={knowledgeBaseItem.href}
            className={linkClasses(
              isItemActive(pathname, knowledgeBaseItem.href)
            )}
          >
            <NavIcon name={knowledgeBaseItem.icon} />
            <span>{knowledgeBaseItem.name}</span>
          </Link>

          <div className="pt-2" />

          <Link
            href="/account"
            className={linkClasses(isItemActive(pathname, "/account"))}
          >
            <CircleUserIcon size={20} strokeWidth={1.75} className="shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-sm">
                {user?.name ?? "Account"}
              </span>
              {user && (
                <span className="block text-xs font-normal capitalize text-green-100">
                  {user.role}
                </span>
              )}
            </span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-[15px] text-green-100 transition hover:bg-white/10"
          >
            <LogOutIcon size={20} strokeWidth={1.75} className="shrink-0" />
            <span>Log Out</span>
          </button>
        </nav>
      </aside>
    </>
  );
}
