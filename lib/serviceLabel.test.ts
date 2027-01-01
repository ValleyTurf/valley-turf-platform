import { describe, expect, it } from "vitest";
import { serviceLabel } from "@/lib/serviceLabel";

describe("serviceLabel", () => {
  it("drops the customer in front", () => {
    expect(serviceLabel("Tuckett - Maintenance - Monthly")).toBe("Maintenance - Monthly");
    expect(serviceLabel("Shannon Stych - Initial Full Cleaning")).toBe("Initial Full Cleaning");
    expect(serviceLabel("Lehi Cove - Weekly Turf Maintenance - Dog Park")).toBe("Weekly Turf Maintenance - Dog Park");
  });
  it("leaves a title with no customer whole", () => {
    expect(serviceLabel("Full Cleaning - Returning")).toBe("Full Cleaning - Returning");
    expect(serviceLabel("Weekly Turf Maintenance - Dog Park")).toBe("Weekly Turf Maintenance - Dog Park");
    expect(serviceLabel("Bi-Weekly Maintenance")).toBe("Bi-Weekly Maintenance");
  });
  it("copes with nothing", () => {
    expect(serviceLabel(null)).toBeNull();
    expect(serviceLabel("  ")).toBeNull();
  });
});
