import { describe, expect, it } from "vitest";
import { summarizeTipYear } from "./tipYearLogic";

const visits = [
  { jobber_visit_id: "v1", jobber_invoice_id: "i1", job_number: "1", start_at: "2026-08-04T15:00:00Z", completed_at: null },
  { jobber_visit_id: "v2", jobber_invoice_id: "i2", job_number: "2", start_at: "2026-02-04T15:00:00Z", completed_at: null },
];
const assignments = [
  { jobber_visit_id: "v1", assigned_user_id: "a" },
  { jobber_visit_id: "v1", assigned_user_id: "b" },
];
const payments = [
  { jobber_payment_id: "p1", jobber_invoice_id: "i1", tip_amount: 50, payment_date: "2026-08-05" },
  { jobber_payment_id: "p2", jobber_invoice_id: "i2", tip_amount: 20, payment_date: "2026-02-05" },
  { jobber_payment_id: "p3", jobber_invoice_id: "none", tip_amount: 10, payment_date: "2026-02-06" },
];

describe("summarizeTipYear", () => {
  it("splits crew tips and lists the ones with nobody on them", () => {
    const r = summarizeTipYear(2026, payments, visits, assignments, new Map());
    expect(r.total).toBe(80);
    expect(r.people.map((p) => p.total)).toEqual([25, 25]);
    expect(r.people[0].months[7]).toBe(25);
    expect(r.unassignedIds).toEqual(["p2", "p3"]);
    expect(r.unassignedTotal).toBe(30);
  });

  it("uses hand-set people, even over the crew or with no visit", () => {
    const overrides = new Map([
      ["p1", ["c"]],
      ["p2", ["a", "b"]],
      ["p3", ["a"]],
    ]);
    const r = summarizeTipYear(2026, payments, visits, assignments, overrides);
    expect(r.unassignedIds).toEqual([]);
    expect(Object.fromEntries(r.people.map((p) => [p.userId, p.total]))).toEqual({ c: 50, a: 20, b: 10 });
    expect(r.people.reduce((t, p) => t + p.total, 0)).toBe(r.total);
  });
});
