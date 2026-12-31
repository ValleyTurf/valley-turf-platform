// Revenue page: top customers, top ZIP codes or cities, and revenue by
// service, each with who is in it. Pure, so it's tested.

export type GroupCustomer = { id: string; name: string; invoices: number; revenue: number };

export type GroupSummary = {
  name: string;
  invoices: number;
  revenue: number;
  averageTicket: number;
  // Biggest first.
  customers: GroupCustomer[];
};

export type InvoiceRow = { customer: { id: string; name: string }; total: number; group: string | null };

export function summarizeCustomers(invoices: InvoiceRow[]): GroupCustomer[] {
  const customers = new Map<string, GroupCustomer>();
  for (const { customer, total } of invoices) {
    const row = customers.get(customer.id) ?? { id: customer.id, name: customer.name, invoices: 0, revenue: 0 };
    row.invoices += 1;
    row.revenue += total;
    customers.set(customer.id, row);
  }
  return [...customers.values()].sort((a, b) => b.revenue - a.revenue);
}

// Invoices with no group (a customer with no ZIP on file) are left out.
export function summarizeGroups(invoices: InvoiceRow[]): GroupSummary[] {
  const groups = new Map<string, InvoiceRow[]>();
  for (const invoice of invoices) {
    if (!invoice.group) continue;
    groups.set(invoice.group, [...(groups.get(invoice.group) ?? []), invoice]);
  }

  return [...groups]
    .map(([name, rows]) => {
      const revenue = rows.reduce((sum, row) => sum + row.total, 0);
      return { name, invoices: rows.length, revenue, averageTicket: revenue / rows.length, customers: summarizeCustomers(rows) };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

// 85142-1234 is the same place as 85142.
export function zipCode(raw: string | null): string | null {
  return raw?.trim().replace(/^(\d{5})-?\d{4}$/, "$1") || null;
}

// "GILBERT" and "gilbert" are both Gilbert.
export function cityName(raw: string | null): string | null {
  return raw?.trim().toLowerCase().replace(/(^|[\s-])[a-z]/g, (letter) => letter.toUpperCase()) || null;
}
