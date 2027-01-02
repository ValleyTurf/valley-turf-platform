import { execSync } from "child_process";
import { describe, expect, it } from "vitest";
import { ACCESS, accessFor, can, canOpen, EVERYTHING, fromOldSections, needsFor, SUGGESTED, type AccessKey } from "@/lib/accessRules";

const ALL_OLD = Object.fromEntries(
  ["job_costing", "financials", "marketing_analytics", "customer_intelligence", "settings_audit", "quotes", "jobs", "customer_portal", "general_access"].map((s) => [s, true]),
);
const staff = { id: "u2", role: "staff" as const };

describe("who can open what", () => {
  it("has a rule for every page", () => {
    const pages = execSync(`find "app/(platform)" -name page.tsx`).toString().trim().split("\n").map((file) => file.replace("app/(platform)", "").replace("/page.tsx", "").replace(/\[\w+\]/g, "x1"));
    expect(pages.length).toBeGreaterThan(80);
    const adminOnly = pages.filter((page) => needsFor(page) === "admin").sort();
    expect(adminOnly).toEqual(
      ["/command-center", "/copilot", "/customers/duplicates", "/expenses/import", "/settings/backup", "/settings/business", "/settings/customer-emails", "/settings/notifications", "/settings/permissions", "/team"],
    );
  });
  it("is closed to anyone but an admin when a page isn't listed", () => {
    expect(canOpen("/something-new", "manager", EVERYTHING)).toBe(false);
    expect(canOpen("/something-new", "admin", new Set())).toBe(true);
    expect(canOpen("/settings/permissions", "manager", EVERYTHING)).toBe(false);
  });
  it("always opens My Day, Timeclock and the Knowledge Base", () => {
    for (const page of ["/my-day", "/my-day/load-out", "/timeclock", "/account", "/knowledge-base/12"]) expect(canOpen(page, "staff", new Set())).toBe(true);
    for (const page of ["/health", "/revenue", "/customers/1", "/api/visits/export", "/knowledge-base/new"]) expect(canOpen(page, "staff", new Set())).toBe(false);
  });
  it("goes by the closest rule", () => {
    const only = (...keys: AccessKey[]) => new Set(keys);
    expect(canOpen("/revenue/profit-loss/2027-01", "staff", only("revenue"))).toBe(false);
    expect(canOpen("/revenue/recurring", "staff", only("revenue"))).toBe(true);
    expect(canOpen("/equipment/truck", "staff", only("materials"))).toBe(false);
    expect(canOpen("/jobs/5/edit", "staff", only("jobs"))).toBe(false);
    expect(canOpen("/campaigns", "staff", only("marketing"))).toBe(false);
    expect(canOpen("/campaigns/door-hanger", "staff", only("marketing"))).toBe(true);
  });
  it("needs the page for anything under it", () => {
    expect(can(new Set<AccessKey>(["jobs_edit"]), "jobs_edit")).toBe(false);
    expect(can(new Set<AccessKey>(["jobs_edit", "jobs"]), "jobs_edit")).toBe(true);
    expect(can(new Set<AccessKey>(["my_day_call"]), "my_day_call")).toBe(true);
  });
  it("opens one conversation from My Day without opening the inbox", () => {
    const access = new Set<AccessKey>(["my_day_text"]);
    expect(canOpen("/messages/Z2lk", "staff", access)).toBe(true);
    expect(canOpen("/messages", "staff", access)).toBe(false);
    expect(canOpen("/messages/group", "staff", access)).toBe(false);
  });
});

describe("where it comes from", () => {
  it("starts out the way it was: everything on is everything they could do", () => {
    const access = accessFor(staff, [], ALL_OLD);
    const off = ACCESS.map((info) => info.key).filter((key) => !can(access, key));
    expect(off.sort()).toEqual(["crew", "crew_timeclock", "invoices_refund", "knowledge_edit", "messages_group", "my_day_everyone", "truck_mileage"]);
    expect([...fromOldSections("staff", {})].filter((key) => can(fromOldSections("staff", {}), key)).sort()).toEqual(
      ["knowledge", "my_day", "my_day_call", "show_contact", "show_past", "timeclock"],
    );
  });
  it("uses what's saved, and a person's own column over their role's", () => {
    const row = (who: string, permission: string, allowed: boolean) => ({ who, permission, allowed });
    const saved = [row("staff", "revenue", false), row("staff", "nonsense", true)];
    expect(can(accessFor(staff, saved, ALL_OLD), "revenue")).toBe(false);
    expect(can(accessFor(staff, [...saved, row("user:u2", "revenue", true)], ALL_OLD), "revenue")).toBe(true);
    expect(accessFor({ id: "u1", role: "admin" }, [row("user:u1", "revenue", false)], {})).toBe(EVERYTHING);
  });
  it("suggests no prices, truck or customer lists for the crew", () => {
    for (const key of ["show_prices", "show_billing", "show_contact", "truck", "customers_all", "messages"] as AccessKey[]) expect(can(SUGGESTED.staff, key)).toBe(false);
    for (const key of ["show_past", "my_day_text", "my_day_call", "schedule", "customers"] as AccessKey[]) expect(can(SUGGESTED.staff, key)).toBe(true);
  });
});
