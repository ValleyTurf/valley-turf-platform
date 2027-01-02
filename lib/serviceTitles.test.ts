import { describe, expect, it } from "vitest";
import { customerServiceName } from "@/lib/serviceNames";
import { serviceLabel } from "@/lib/serviceLabel";
import { frequencyFromTitle } from "@/lib/recurringRevenueLogic";
import { PLAN_SERVICES, SERVICES, serviceTitle, visitTitle } from "./serviceTitles";

describe("service names", () => {
  it("are read whole, with no customer to cut off", () => {
    for (const name of SERVICES) expect(serviceLabel(name)).toBe(name);
    expect(serviceLabel("Initial Full Cleaning - Large section")).toBe("Initial Full Cleaning - Large section");
    expect(serviceLabel("Ray - Full - Monthly")).toBe("Full - Monthly");
  });
  it("say how often", () => {
    for (const [name, frequency] of PLAN_SERVICES) expect(frequencyFromTitle(name)).toBe(frequency);
  });
  it("turn a quote's service into a job title", () => {
    expect(["Quarterly Turf Cleaning", "Full Cleaning - Returning", "initial full cleaning", "Turf Repair", "", null].map(serviceTitle)).toEqual([
      "Quarterly Full Cleaning",
      "Returning Full Cleaning",
      "Initial Full Cleaning",
      "Turf Repair",
      "Service",
      "Service",
    ]);
  });
  it("read the same to customers, old or new", () => {
    expect(["Ray - Maintenance - Monthly", "Monthly Maintenance", "Ray - Full - Monthly", "Monthly Full Cleaning"].map(customerServiceName)).toEqual([
      "Monthly Maintenance",
      "Monthly Maintenance",
      "Full Cleaning",
      "Full Cleaning",
    ]);
    expect(["Returning Full Cleaning", "Initial Full Cleaning - Large section", null].map(customerServiceName)).toEqual([
      "Returning Full Cleaning",
      "Initial Full Cleaning - Large section",
      "Turf cleaning",
    ]);
  });
});

describe("visitTitle", () => {
  it("goes by the month for a monthly plan", () => {
    expect(visitTitle("2027-03-04", "Monthly Maintenance", "monthly", [3, 9])).toBe("Monthly Full Cleaning");
    expect(visitTitle("2027-04-04", "Monthly Maintenance", "monthly", [3, 9])).toBe("Monthly Maintenance");
    expect(visitTitle("2027-04-04", "Spray Only", "monthly", null)).toBe("Spray Only");
  });
  it("leaves every other job alone", () => {
    expect(visitTitle("2027-04-04", "Bimonthly Maintenance", "bimonthly", [3, 9])).toBe("Bimonthly Maintenance");
    expect(visitTitle("2027-03-04", "Initial Full Cleaning", null, [3, 9])).toBe("Initial Full Cleaning");
  });
});
