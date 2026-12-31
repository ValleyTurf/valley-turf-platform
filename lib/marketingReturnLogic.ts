// Pure math for the marketing return dashboard: marketing spend, leads,
// new customers and the revenue they brought, grouped by channel (the same
// values as customers.referral_source). No database here; the loader is
// lib/marketingReturn.ts.

export const NOT_RECORDED = "not_recorded";
export const UNASSIGNED = "unassigned";

// Which channel a marketing expense belongs to, from the vendor and
// description text. Anything that does not match lands in "unassigned" so
// it is visible instead of silently ignored.
const VENDOR_RULES: Array<{ channel: string; words: string[] }> = [
  { channel: "google", words: ["google", "adwords", "local services", "lsa"] },
  { channel: "facebook", words: ["facebook", "meta ", "meta*", "fb ads", "fb.com"] },
  { channel: "instagram", words: ["instagram"] },
  { channel: "nextdoor", words: ["nextdoor"] },
  { channel: "yard_sign", words: ["yard sign", "lawn sign", "signarama"] },
  {
    channel: "flyer_door_hanger",
    words: ["flyer", "door hanger", "doorhanger", "vistaprint", "postcard", "mailer", "print", "canva"],
  },
];

export function channelForSpend(vendor: string | null, description: string | null): string {
  const text = `${vendor ?? ""} ${description ?? ""}`.toLowerCase();

  for (const rule of VENDOR_RULES) {
    if (rule.words.some((word) => text.includes(word))) return rule.channel;
  }

  return UNASSIGNED;
}

export type SpendRule = {
  vendor: string;
  channel: string;
  share: number;
  startsOn: string | null;
  endsOn: string | null;
};

// Splits one expense across channels using the saved rules
// (marketing_spend_rules, migration 154). Whatever the rules don't cover
// stays "unassigned"; with no matching rule, the word list above decides.
export function splitSpend(
  expense: { vendor: string | null; description: string | null; date: string; amount: number },
  rules: SpendRule[]
): Array<{ channel: string; amount: number }> {
  const vendor = (expense.vendor ?? expense.description ?? "").toLowerCase();
  const matched = rules.filter(
    (r) =>
      vendor.includes(r.vendor.toLowerCase()) &&
      (!r.startsOn || expense.date >= r.startsOn) &&
      (!r.endsOn || expense.date <= r.endsOn)
  );
  if (matched.length === 0) {
    return [{ channel: channelForSpend(expense.vendor, expense.description), amount: expense.amount }];
  }

  const covered = matched.reduce((sum, r) => sum + r.share, 0);
  // Overlapping rules never add up to more than was spent.
  const scale = covered > 1 ? 1 / covered : 1;
  const parts = matched.map((r) => ({ channel: r.channel, amount: expense.amount * r.share * scale }));
  if (covered < 0.999) parts.push({ channel: UNASSIGNED, amount: expense.amount * (1 - covered) });
  return parts;
}

// A lead's channel: what they said on the form, else QR scans count as QR
// code, else not recorded.
// What the lead told us first; otherwise where the website saw them come
// from (leads.auto_channel, migration 138); otherwise QR scans by source.
export function channelForLead(
  howHeard: string | null,
  source: string | null,
  autoChannel: string | null = null
): string {
  if (howHeard) return howHeard;
  if (autoChannel) return autoChannel;
  if ((source ?? "").toLowerCase().includes("qr")) return "qr_code";
  return NOT_RECORDED;
}

export type ChannelRow = {
  channel: string;
  spend: number;
  leads: number;
  customers: number;
  revenue: number;
  costPerLead: number | null;
  costPerCustomer: number | null;
  // Revenue earned per $1 of spend; null when nothing was spent.
  returnPerDollar: number | null;
};

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? Math.round((numerator / denominator) * 100) / 100 : null;
}

export function buildChannelRows(input: {
  spend: Array<{ channel: string; amount: number }>;
  leads: Array<{ channel: string }>;
  customers: Array<{ channel: string; revenue: number }>;
}): { rows: ChannelRow[]; total: ChannelRow } {
  const byChannel = new Map<string, { spend: number; leads: number; customers: number; revenue: number }>();

  const slot = (channel: string) => {
    let entry = byChannel.get(channel);
    if (!entry) {
      entry = { spend: 0, leads: 0, customers: 0, revenue: 0 };
      byChannel.set(channel, entry);
    }
    return entry;
  };

  for (const s of input.spend) slot(s.channel).spend += s.amount;
  for (const l of input.leads) slot(l.channel).leads += 1;
  for (const c of input.customers) {
    const entry = slot(c.channel);
    entry.customers += 1;
    entry.revenue += c.revenue;
  }

  const toRow = (channel: string, e: { spend: number; leads: number; customers: number; revenue: number }): ChannelRow => ({
    channel,
    spend: Math.round(e.spend * 100) / 100,
    leads: e.leads,
    customers: e.customers,
    revenue: Math.round(e.revenue * 100) / 100,
    costPerLead: ratio(e.spend, e.leads),
    costPerCustomer: ratio(e.spend, e.customers),
    returnPerDollar: ratio(e.revenue, e.spend),
  });

  const rows = Array.from(byChannel.entries())
    .map(([channel, e]) => toRow(channel, e))
    .sort((a, b) => b.customers - a.customers || b.spend - a.spend || b.leads - a.leads);

  const sum = rows.reduce(
    (acc, r) => ({
      spend: acc.spend + r.spend,
      leads: acc.leads + r.leads,
      customers: acc.customers + r.customers,
      revenue: acc.revenue + r.revenue,
    }),
    { spend: 0, leads: 0, customers: 0, revenue: 0 }
  );

  return { rows, total: toRow("total", sum) };
}

// New customers: those whose very first invoice falls on/after the start
// date. Revenue: their invoices from the start date forward.
export function newCustomersFromInvoices(
  invoices: Array<{ clientId: string; issueDate: string; amount: number }>,
  startDate: string
): Array<{ clientId: string; since: string; revenue: number }> {
  const firstDate = new Map<string, string>();
  for (const inv of invoices) {
    const current = firstDate.get(inv.clientId);
    if (!current || inv.issueDate < current) firstDate.set(inv.clientId, inv.issueDate);
  }

  const revenue = new Map<string, number>();
  for (const inv of invoices) {
    const first = firstDate.get(inv.clientId);
    if (!first || first < startDate || inv.issueDate < startDate) continue;
    revenue.set(inv.clientId, (revenue.get(inv.clientId) ?? 0) + inv.amount);
  }

  return Array.from(revenue.entries()).map(([clientId, amount]) => ({
    clientId,
    since: firstDate.get(clientId) as string,
    revenue: amount,
  }));
}

export type NewCustomerMonth = { month: string; customers: number; revenue: number };

// The last `count` months, oldest first: how many customers started in each
// and what they've been invoiced since.
export function newCustomersByMonth(
  invoices: Array<{ clientId: string; issueDate: string; amount: number }>,
  today: string,
  count: number
): NewCustomerMonth[] {
  const [year, month] = today.split("-").map(Number);
  const months = Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7)
  );
  const started = newCustomersFromInvoices(invoices, `${months[0]}-01`);
  return months.map((key) => {
    const these = started.filter((c) => c.since.startsWith(key));
    return { month: key, customers: these.length, revenue: these.reduce((sum, c) => sum + c.revenue, 0) };
  });
}

// QR codes and links are opened on phones. Clicks from a computer are nearly
// all scanners in data centers (Singapore, Tokyo, Council Bluffs) pretending
// to be a browser, so they're counted apart.
export function isPhone(userAgent: string | null): boolean {
  return /iPhone|iPad|Android|Mobile/i.test(userAgent ?? "");
}
