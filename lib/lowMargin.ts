// Ryan's line for a low margin (good is over 50%).
export const LOW_MARGIN = 30;

export const isLowMargin = (margin: number | null): boolean => margin !== null && margin < LOW_MARGIN;

type Job = { client_id: string | null; client_name: string; revenue: number; direct_cost: number; estimated_profit: number };

// Customers under the line, lowest first. Jobs with no costs logged are left
// out: they look all profit and would hide the ones that aren't.
export function lowMarginCustomers(jobs: Job[]): { id: string; name: string; revenue: number; profit: number; margin: number }[] {
  const byCustomer = new Map<string, { id: string; name: string; revenue: number; profit: number }>();
  for (const job of jobs) {
    if (!job.client_id || job.direct_cost <= 0 || job.revenue <= 0) continue;
    const customer = byCustomer.get(job.client_id) ?? { id: job.client_id, name: job.client_name, revenue: 0, profit: 0 };
    customer.revenue += job.revenue;
    customer.profit += job.estimated_profit;
    byCustomer.set(job.client_id, customer);
  }
  return [...byCustomer.values()]
    .map((customer) => ({ ...customer, margin: (customer.profit / customer.revenue) * 100 }))
    .filter((customer) => isLowMargin(customer.margin))
    .sort((a, b) => a.margin - b.margin);
}
