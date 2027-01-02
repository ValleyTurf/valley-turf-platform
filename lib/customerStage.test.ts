import { describe, expect, it } from "vitest";
import { customerStage } from "./customerStage";
import { FREQUENCY_OPTIONS, PLANS, planName, planService } from "./planNames";
import { frequencyFromTitle } from "./recurringRevenueLogic";
import { classifyServiceLabel, type ServiceColorRule } from "./scheduleServiceColorPalette";

const today = "2027-01-02";
const none = { plans: 0, lastVisit: null, nextVisit: null, paid: false };

describe("customerStage", () => {
  it("sorts people by what they have now, then what they had", () => {
    expect(customerStage({ ...none, plans: 1, lastVisit: "2024-01-01" }, today)).toBe("plan");
    expect(customerStage({ ...none, nextVisit: "2027-01-09" }, today)).toBe("recent");
    expect(customerStage({ ...none, lastVisit: "2026-01-02" }, today)).toBe("recent");
    expect(customerStage({ ...none, lastVisit: "2026-01-01" }, today)).toBe("past");
    expect(customerStage({ ...none, paid: true }, today)).toBe("past");
    expect(customerStage(none, today)).toBe("never");
  });
});

describe("plan names", () => {
  it("reads back as the same plan, in a job title too", () => {
    for (const plan of PLANS) expect(frequencyFromTitle(planService(plan))).toBe(plan);
    expect([planName("triannual"), planName("semiannual"), planName("bimonthly"), planName(null)]).toEqual(["Triannual", "Semi-Annual", "Bimonthly", null]);
    expect(FREQUENCY_OPTIONS.find((option) => option.value === "bimonthly")?.label).toBe("Bimonthly (every 2 months)");
  });
  it("gets the color its visits have", () => {
    const rule = (keywords: string[], colorKey: ServiceColorRule["colorKey"]) => ({ id: colorKey, sortOrder: 1, label: "", keywords, colorKey, isDefault: keywords.length === 0 });
    const rules = [rule(["bimonthly"], "orange"), rule(["semi annual"], "mint"), rule(["maintenance", "monthly"], "purple"), rule(["weekly"], "pink"), rule([], "emerald")];
    const color = (plan: (typeof PLANS)[number]) => classifyServiceLabel(planService(plan), rules).colorKey;
    expect([color("monthly"), color("bimonthly"), color("semiannual"), color("biweekly"), color("triannual")]).toEqual(["purple", "orange", "mint", "pink", "emerald"]);
  });
});
