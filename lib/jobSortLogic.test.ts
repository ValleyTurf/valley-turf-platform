import { describe, expect, it } from "vitest";
import { sortJobs, type SortableJob } from "./jobSortLogic";

const job = (client_name: string, profit_margin_pct: number | null, estimated_profit: number, laborCost = 20): SortableJob => ({
  client_name, profit_margin_pct, estimated_profit, laborCost, materialCost: 0, issue_date: "2026-12-01", revenue: 100, direct_cost: laborCost, overhead_allocated: 5,
});
const names = (jobs: SortableJob[]) => jobs.map((j) => j.client_name);

describe("job order inside a category", () => {
  const jobs = [job("big thin", 10, 90), job("not logged", 95, 95, 0), job("loss", -20, -10), job("small strong", 60, 40), job("no revenue", null, -5)];

  it("puts the strongest margin first, with unlogged and unknown ones last", () => {
    expect(names(sortJobs(jobs, "margin", true))).toEqual(["small strong", "big thin", "loss", "not logged", "no revenue"]);
  });
  it("still keeps those last when the weakest come first", () => {
    expect(names(sortJobs(jobs, "margin", false)).slice(0, 3)).toEqual(["loss", "big thin", "small strong"]);
  });
  it("sorts by profit and by name", () => {
    expect(names(sortJobs(jobs, "profit", true))[0]).toBe("big thin");
    expect(names(sortJobs(jobs, "customer", false))[0]).toBe("big thin");
  });
  it("leaves the original list alone", () => {
    sortJobs(jobs, "margin", true);
    expect(jobs[0].client_name).toBe("big thin");
  });
});
