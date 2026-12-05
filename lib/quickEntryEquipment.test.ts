import { describe, it, expect } from "vitest";
import { matchQuickEntryEquipment, quickEquipmentFieldName } from "./quickEntryEquipment";

const eq = (id: string, name: string) => ({ id, name });

describe("matchQuickEntryEquipment", () => {
  it("finds all three, including a vacuum with a longer name", () => {
    const rows = [eq("1", "Mower"), eq("2", "Blower"), eq("3", "Power Broom"), eq("4", "Yellow Turf Vacuum")];
    expect(matchQuickEntryEquipment(rows).map((r) => r.id)).toEqual(["2", "3", "4"]);
  });
  it("prefers an exact name over a partial one", () => {
    const rows = [eq("1", "Backpack Blower XL"), eq("2", "Blower")];
    expect(matchQuickEntryEquipment(rows).map((r) => r.id)).toEqual(["2"]);
  });
  it("skips equipment that does not exist", () => {
    expect(matchQuickEntryEquipment([eq("1", "Blower")]).map((r) => r.id)).toEqual(["1"]);
  });
});

describe("quickEquipmentFieldName", () => {
  it("is keyed by id", () => {
    expect(quickEquipmentFieldName("abc")).toBe("equip_abc");
  });
});
