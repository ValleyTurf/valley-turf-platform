import { describe, expect, it } from "vitest";
import { addMonths, currentOdometer, describeDue, dueItems, type TruckServiceEntry } from "./truckMaintenanceLogic";

function entry(over: Partial<TruckServiceEntry>): TruckServiceEntry {
  return {
    id: Math.random().toString(),
    service_date: "2026-11-01",
    odometer_miles: null,
    service_type: "Oil change",
    vendor: null,
    cost: null,
    notes: null,
    next_due_miles: null,
    next_due_date: null,
    ...over,
  };
}

describe("addMonths", () => {
  it("adds months and clamps the day", () => {
    expect(addMonths("2026-11-28", 6)).toBe("2027-05-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 12)).toBe("2027-11-15");
  });
});

describe("dueItems", () => {
  const today = "2026-11-28";

  it("uses the highest odometer and only the latest entry per type", () => {
    const entries = [
      entry({ service_date: "2026-05-01", odometer_miles: 40000, next_due_miles: 45000 }),
      entry({ service_date: "2026-11-01", odometer_miles: 50000, next_due_miles: 55000 }),
      entry({ service_type: "Odometer reading", service_date: "2026-11-27", odometer_miles: 54700 }),
    ];
    expect(currentOdometer(entries)).toBe(54700);
    const items = dueItems(entries, today);
    expect(items.length).toBe(1);
    expect(items[0].milesLeft).toBe(300);
    expect(items[0].status).toBe("soon");
  });

  it("flags overdue by miles or by date and sorts overdue first", () => {
    const entries = [
      entry({ service_type: "Registration", next_due_date: "2027-03-01", service_date: "2026-03-01" }),
      entry({ service_type: "Brakes", next_due_date: "2026-11-20", service_date: "2025-11-20" }),
      entry({ service_type: "Oil change", odometer_miles: 60000, next_due_miles: 59000 }),
    ];
    const items = dueItems(entries, today);
    expect(items.map((i) => i.status)).toEqual(["overdue", "overdue", "ok"]);
    expect(items[2].serviceType).toBe("Registration");
    expect(describeDue(items.find((i) => i.serviceType === "Brakes")!)).toBe("8 days past due");
  });

  it("treats a type with a miles due but no odometer as ok and says so", () => {
    const items = dueItems([entry({ next_due_miles: 5000 })], today);
    expect(items[0].status).toBe("ok");
    expect(describeDue(items[0]).includes("add an odometer")).toBe(true);
  });
});
