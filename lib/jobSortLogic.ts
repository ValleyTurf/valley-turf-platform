// Order of the job list inside a category on Job Costing Analytics
// (Ryan, 2026-12-26: strongest margin first, weakest last).
export type SortableJob = {
  client_name: string;
  issue_date: string | null;
  revenue: number;
  direct_cost: number;
  overhead_allocated: number;
  estimated_profit: number;
  profit_margin_pct: number | null;
  laborCost: number;
  materialCost: number;
};

export type JobSort = "margin" | "profit" | "revenue" | "cost" | "date" | "customer";

// With no labor or materials recorded, the margin isn't real: it would
// put the job at the top as the best one.
export const missingCosts = (job: SortableJob) => job.laborCost === 0 && job.materialCost === 0;

function valueOf(job: SortableJob, by: JobSort): number | string | null {
  switch (by) {
    case "margin":
      return missingCosts(job) ? null : job.profit_margin_pct;
    case "profit":
      return missingCosts(job) ? null : job.estimated_profit;
    case "revenue":
      return job.revenue;
    case "cost":
      return missingCosts(job) ? null : job.direct_cost + job.overhead_allocated;
    case "date":
      return job.issue_date;
    case "customer":
      return job.client_name.toLowerCase();
  }
}

// Jobs without a real number go last whichever way it's sorted.
export function sortJobs<T extends SortableJob>(jobs: T[], by: JobSort, highFirst: boolean): T[] {
  return [...jobs].sort((a, b) => {
    const x = valueOf(a, by);
    const y = valueOf(b, by);
    if (x === null || y === null) return x === y ? b.revenue - a.revenue : x === null ? 1 : -1;
    const order = x < y ? -1 : x > y ? 1 : 0;
    if (order === 0) return b.estimated_profit - a.estimated_profit;
    return highFirst ? -order : order;
  });
}
