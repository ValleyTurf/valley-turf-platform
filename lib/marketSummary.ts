// The bottom of Customer Intelligence: top customers, and top ZIP codes or
// cities with who is in each. Pure, so it's tested.

export type MarketCustomer = { id: string; name: string; invoices: number; revenue: number };

export type MarketSummary = {
  market: string;
  invoices: number;
  revenue: number;
  averageTicket: number;
  // Biggest first.
  customers: MarketCustomer[];
};

type InvoiceRow = { customer: { id: string; name: string; market: string | null }; total: number };

export function summarizeCustomers(invoices: InvoiceRow[]): MarketCustomer[] {
  const customers = new Map<string, MarketCustomer>();
  for (const { customer, total } of invoices) {
    const row = customers.get(customer.id) ?? { id: customer.id, name: customer.name, invoices: 0, revenue: 0 };
    row.invoices += 1;
    row.revenue += total;
    customers.set(customer.id, row);
  }
  return [...customers.values()].sort((a, b) => b.revenue - a.revenue);
}

export function summarizeMarkets(invoices: InvoiceRow[], mode: "zip" | "city"): MarketSummary[] {
  const markets = new Map<string, { market: string; rows: InvoiceRow[] }>();

  for (const invoice of invoices) {
    const raw = invoice.customer.market?.trim();
    if (!raw) continue;
    // 85142-1234 is the same place as 85142.
    const market = mode === "zip" ? raw.replace(/^(\d{5})-?\d{4}$/, "$1") : cityName(raw);
    const group = markets.get(market) ?? { market, rows: [] };
    group.rows.push(invoice);
    markets.set(market, group);
  }

  return [...markets.values()]
    .map(({ market, rows }) => {
      const revenue = rows.reduce((sum, row) => sum + row.total, 0);
      return { market, invoices: rows.length, revenue, averageTicket: revenue / rows.length, customers: summarizeCustomers(rows) };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

// "GILBERT" and "gilbert" are both Gilbert.
export function cityName(raw: string): string {
  return raw.trim().toLowerCase().replace(/(^|[\s-])[a-z]/g, (letter) => letter.toUpperCase());
}
