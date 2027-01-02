// What Manager and Staff logins can open and see (Ryan, 2027-01-02): a switch
// for every page on the sidebar, smaller ones for what can be done there, and a
// few for what shows on any page. Admins always have everything.
//
// Pure, and nothing here may import lib/supabase-server.ts: the sidebar and
// proxy.ts both use it, and neither can load that.
import type { Role } from "@/lib/auth";

export type Switch = { key: string; label: string; always?: boolean; under?: Switch[]; menu?: string };
export type SwitchGroup = { title: string; switches: Switch[] };

// In the order of the sidebar. `menu` is the name on it.
export const SWITCHES = [
  {
    title: "Shows on any page",
    switches: [
      { key: "show_prices", label: "Prices: what a visit or job costs the customer" },
      { key: "show_billing", label: "Invoices, payments and balances" },
      { key: "show_costs", label: "Costs, profit and margin" },
      { key: "show_pay", label: "Other people's hours and pay" },
      { key: "show_contact", label: "Customer phone numbers and emails, written out" },
      { key: "show_past", label: "Past visits, notes and photos" },
    ],
  },
  {
    title: "Top of the menu",
    switches: [
      { key: "dashboard", label: "Dashboard", menu: "Dashboard" },
      {
        key: "my_day",
        label: "My Day, with On My Way, timers, notes and photos",
        menu: "My Day",
        always: true,
        under: [
          { key: "my_day_call", label: "Call customers on their visits" },
          { key: "my_day_text", label: "Text customers on their visits" },
          { key: "my_day_everyone", label: "Everyone's visits, not just their own" },
        ],
      },
      {
        key: "messages",
        label: "Messages",
        menu: "Messages",
        under: [
          { key: "messages_send", label: "Text, email and call any customer" },
          { key: "messages_group", label: "Text a Group and campaigns" },
        ],
      },
      { key: "schedule", label: "Schedule", menu: "Schedule", under: [{ key: "schedule_move", label: "Move, skip and assign visits" }] },
      { key: "timeclock", label: "Timeclock, with their own hours and pay", menu: "Timeclock", always: true },
      {
        key: "knowledge",
        label: "Knowledge Base",
        menu: "Knowledge Base",
        always: true,
        under: [{ key: "knowledge_edit", label: "Add and change articles" }],
      },
    ],
  },
  {
    title: "Jobs",
    switches: [
      { key: "leads", label: "Leads & Quotes", menu: "Leads & Quotes", under: [{ key: "quotes_edit", label: "Make and send quotes, with prices" }] },
      { key: "jobs", label: "Jobs", menu: "Jobs", under: [{ key: "jobs_edit", label: "Add, change and cancel jobs, with prices" }] },
      { key: "job_costs", label: "Log Job Costs", menu: "Log Job Costs" },
    ],
  },
  {
    title: "Financial",
    switches: [
      { key: "revenue", label: "Revenue", menu: "Revenue" },
      {
        key: "invoices",
        label: "Invoices & Payments",
        menu: "Invoices & Payments",
        under: [
          { key: "invoices_charge", label: "Send invoices and charge cards" },
          { key: "invoices_refund", label: "Refund" },
        ],
      },
      { key: "expenses", label: "Expenses, with bank accounts", menu: "Expenses" },
      { key: "profit_loss", label: "Profit & Loss, with year-end books", menu: "Profit & Loss" },
    ],
  },
  {
    title: "Customers",
    switches: [
      {
        key: "customers",
        label: "Customers",
        menu: "Customers",
        under: [
          { key: "customers_all", label: "All customers, not just ones on their visits" },
          { key: "customers_edit", label: "Change customer details" },
        ],
      },
      { key: "intelligence", label: "Customer Intelligence", menu: "Customer Intelligence" },
      { key: "map", label: "Customer Map", menu: "Customer Map" },
    ],
  },
  {
    title: "Equipment",
    switches: [
      { key: "materials", label: "Materials & Costs", menu: "Materials & Costs" },
      { key: "truck", label: "Truck", menu: "Truck", under: [{ key: "truck_mileage", label: "Mileage log" }] },
    ],
  },
  {
    title: "Marketing",
    switches: [
      { key: "reviews", label: "Reviews", menu: "Reviews" },
      { key: "website", label: "Website & SEO", menu: "Website & SEO" },
      { key: "gallery", label: "Photo Gallery", menu: "Photo Gallery" },
      { key: "marketing", label: "Marketing Analytics", menu: "Marketing Analytics" },
    ],
  },
  {
    title: "Operations",
    switches: [
      { key: "crew", label: "Crew", menu: "Crew", under: [{ key: "crew_timeclock", label: "Fix timeclock entries and hand out tips" }] },
      { key: "tasks", label: "Task List", menu: "Task List" },
      {
        key: "settings",
        label: "Settings: autopay, colors, health, audit log",
        menu: "Settings",
        under: [{ key: "settings_bank", label: "Bank Feed" }],
      },
    ],
  },
] as const satisfies readonly SwitchGroup[];

type Top = (typeof SWITCHES)[number]["switches"][number];
type Under = Extract<Top, { under: readonly Switch[] }>["under"][number];
export type AccessKey = Top["key"] | Under["key"];

type Info = { key: AccessKey; label: string; page: AccessKey | null; always: boolean };
export const ACCESS: Info[] = (SWITCHES as readonly SwitchGroup[]).flatMap((group) =>
  group.switches.flatMap((top) => [
    { key: top.key as AccessKey, label: top.label, page: null, always: Boolean(top.always) },
    ...(top.under ?? []).map((sub) => ({ key: sub.key as AccessKey, label: sub.label, page: top.key as AccessKey, always: false })),
  ]),
);
const INFO = new Map(ACCESS.map((info) => [info.key, info]));
export const isAccessKey = (value: string): value is AccessKey => INFO.has(value as AccessKey);

// The switches that are on, for one person.
export type Access = ReadonlySet<AccessKey>;
export const EVERYTHING: Access = new Set(ACCESS.map((info) => info.key));

// Something under a page needs the page too.
export function can(access: Access, key: AccessKey): boolean {
  const info = INFO.get(key)!;
  if (info.always) return true;
  return access.has(key) && (info.page === null || can(access, info.page));
}

// ---------------------------------------------------------------------------
// Pages

const ADMIN = "admin" as const;
const ANYONE = "anyone" as const;
// Every one of the switches listed.
type Needs = typeof ADMIN | typeof ANYONE | readonly AccessKey[];

// The longest match wins. A page that isn't here is for admins only
// (lib/accessRules.test.ts checks that every page is).
const PAGES: Record<string, Needs> = {
  "/my-day": ANYONE,
  "/timeclock": ANYONE,
  "/account": ANYONE,
  "/security": ANYONE,
  "/knowledge-base": ANYONE,
  "/knowledge-base/new": ["knowledge_edit"],
  "/dashboard": ["dashboard"],
  "/messages": ["messages"],
  "/messages/group": ["messages_group"],
  "/schedule": ["schedule"],
  "/schedule/visit-lengths": ["schedule_move"],
  "/leads": ["leads"],
  "/quotes": ["leads"],
  "/quotes/new": ["quotes_edit"],
  "/quotes/pricing": ["quotes_edit"],
  "/measure": ["quotes_edit"],
  "/jobs": ["jobs"],
  "/jobs/new": ["jobs_edit"],
  "/recurring-services": ["jobs"],
  "/visits": ["jobs"],
  "/job-costs": ["job_costs"],
  "/job-costing-analytics": ["job_costs", "show_costs"],
  "/revenue": ["revenue"],
  "/revenue/profit-loss": ["profit_loss"],
  "/revenue/year-end": ["profit_loss"],
  "/revenue/tax-package": ["profit_loss"],
  "/revenue/cfo-memo": ["profit_loss"],
  "/revenue/what-if": ["profit_loss"],
  "/revenue/cash-flow": ["profit_loss"],
  "/revenue/marketing-return": ["marketing"],
  "/revenue/mileage": ["truck_mileage"],
  "/alerts": ["revenue"],
  "/invoices": ["invoices"],
  "/invoices/create": ["invoices_charge"],
  "/invoices/migration": ["messages_group"],
  "/transactions": ["invoices"],
  "/expenses": ["expenses"],
  "/expenses/import": ADMIN,
  "/reconciliation": ["expenses"],
  "/customers": ["customers"],
  "/customers/new": ["customers_edit"],
  "/customers/duplicates": ADMIN,
  "/customers/intelligence": ["intelligence"],
  "/map": ["map"],
  "/materials": ["materials"],
  "/costs": ["materials"],
  "/employees": ["materials"],
  "/equipment": ["materials"],
  "/equipment/truck": ["truck"],
  "/reports/reviews": ["reviews"],
  "/reports/referrals": ["marketing"],
  "/reports/website": ["website"],
  "/reports/showing-up": ["website"],
  "/reports/map-rankings": ["website"],
  "/gallery": ["gallery"],
  // Link and QR code pages, opened from Marketing Analytics; the page that
  // emails and texts a whole list is the one without a name after it.
  "/campaigns": ["marketing"],
  "/crew-status": ["crew"],
  "/timecards": ["crew_timeclock"],
  "/tasks": ["tasks"],
  "/settings": ["settings"],
  "/settings/bank-feed": ["settings_bank"],
  "/health": ["settings"],
  "/audit": ["settings"],
  "/team": ADMIN,
  "/settings/permissions": ADMIN,
  "/settings/business": ADMIN,
  "/settings/notifications": ADMIN,
  "/settings/customer-emails": ADMIN,
  "/settings/backup": ADMIN,
  "/copilot": ADMIN,
  "/command-center": ADMIN,
  // Files and lookups behind the pages.
  "/api/account": ANYONE,
  "/api/push": ANYONE,
  "/api/customers/search": ANYONE,
  "/api/voicemail": ["messages"],
  "/api/invoices": ["show_billing"],
  "/api/visits/export": ["jobs", "show_prices"],
  "/api/transactions/export": ["invoices"],
  "/api/revenue": ["profit_loss"],
  "/api/timecards": ["crew", "show_pay"],
};
const LONGEST_FIRST = Object.keys(PAGES).sort((a, b) => b.length - a.length);

export function needsFor(pathname: string): Needs {
  if (pathname === "/campaigns") return ["messages_group"];
  if (/^\/jobs\/[^/]+\/edit$/.test(pathname)) return ["jobs_edit"];
  if (/^\/quotes\/(?!new$|pricing$)[^/]+$/.test(pathname)) return ["leads", "show_prices"];
  const page = LONGEST_FIRST.find((path) => pathname === path || pathname.startsWith(`${path}/`));
  return page ? PAGES[page] : ADMIN;
}

// One customer's conversation also opens from a visit on My Day. The page
// itself checks that they're on that person's visits.
const ONE_CONVERSATION = /^\/messages\/(?!group$)[^/]+$/;

export function canOpen(pathname: string, role: Role, access: Access): boolean {
  if (role === "admin") return true;
  if (ONE_CONVERSATION.test(pathname) && can(access, "my_day_text")) return true;
  const needs = needsFor(pathname);
  return needs !== ADMIN && (needs === ANYONE || needs.every((key) => can(access, key)));
}

// ---------------------------------------------------------------------------
// Where the switches come from

export type Column = "manager" | "staff" | `user:${string}`;
// A saved switch; anything not saved falls back to how things worked before.
export type SavedSwitch = { who: string; permission: string; allowed: boolean };
// The nine sections Permissions had until 2027-01-02, for one role.
export type OldSections = Partial<Record<string, boolean>>;
export type OldRow = { role: string; section: string; allowed: boolean };
export const oldSections = (rows: OldRow[], role: string): OldSections =>
  Object.fromEntries(rows.filter((row) => row.role === role).map((row) => [row.section, row.allowed]));

// What a role could already do under the old sections, so nothing changes for
// anyone until a switch is saved.
export function fromOldSections(role: "manager" | "staff", old: OldSections): Access {
  const on = (section: string) => old[section] === true;
  const office = on("general_access");
  const manager = role === "manager";
  const rules: Record<AccessKey, boolean> = {
    show_prices: office || on("jobs") || on("quotes") || on("job_costing") || on("financials"),
    show_billing: office || on("job_costing") || on("financials"),
    show_costs: office || on("job_costing") || on("financials"),
    show_pay: manager || on("job_costing"),
    show_contact: true,
    show_past: true,
    dashboard: office,
    my_day: true,
    my_day_call: true,
    my_day_text: on("customer_portal"),
    my_day_everyone: manager,
    messages: on("customer_portal"),
    messages_send: on("customer_portal"),
    messages_group: manager,
    schedule: office,
    schedule_move: office,
    timeclock: true,
    knowledge: true,
    knowledge_edit: manager,
    leads: office || on("quotes"),
    quotes_edit: on("quotes"),
    jobs: office || on("jobs"),
    jobs_edit: on("jobs"),
    job_costs: office,
    revenue: on("financials"),
    invoices: on("job_costing") || on("financials"),
    invoices_charge: on("job_costing"),
    invoices_refund: manager,
    expenses: on("job_costing"),
    profit_loss: on("financials"),
    customers: office,
    customers_all: office,
    customers_edit: office,
    intelligence: on("customer_intelligence"),
    map: office,
    materials: on("job_costing"),
    truck: on("job_costing"),
    truck_mileage: false,
    reviews: on("customer_intelligence"),
    website: on("marketing_analytics"),
    gallery: on("marketing_analytics"),
    marketing: on("financials"),
    crew: manager,
    crew_timeclock: manager,
    tasks: office,
    settings: on("settings_audit"),
    settings_bank: on("settings_audit"),
  };
  return new Set(ACCESS.filter((info) => rules[info.key]).map((info) => info.key));
}

// Their own column if they have one, or their role's.
export function accessFor(person: { id: string; role: Role }, saved: SavedSwitch[], old: OldSections): Access {
  if (person.role === "admin") return EVERYTHING;
  const own: Column = `user:${person.id}`;
  const who = saved.some((row) => row.who === own) ? own : person.role;
  const access = new Set(fromOldSections(person.role, old));
  for (const row of saved) {
    if (row.who !== who || !isAccessKey(row.permission)) continue;
    if (row.allowed) access.add(row.permission);
    else access.delete(row.permission);
  }
  return access;
}

// What was agreed for each role on the mockup, for "Use suggestions".
const STAFF: AccessKey[] = ["show_past", "my_day_call", "my_day_text", "schedule", "customers", "tasks"];
const NOT_MANAGER: AccessKey[] = [
  "show_costs", "show_pay", "messages_group", "revenue", "invoices_refund", "expenses", "profit_loss",
  "materials", "truck_mileage", "marketing", "settings", "settings_bank",
];
export const SUGGESTED: Record<"manager" | "staff", Access> = {
  staff: new Set(STAFF),
  manager: new Set(ACCESS.map((info) => info.key).filter((key) => !NOT_MANAGER.includes(key))),
};
