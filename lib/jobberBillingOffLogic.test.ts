import { describe, it, expect } from "vitest";
import { buildTodoList, idsFromHereDown, pickSwitchedAt, sortNewestFirst } from "./jobberBillingOffLogic";

const row = (id: string, name: string, switchedAt: string | null) => ({ jobberClientId: id, name, switchedAt });

describe("sortNewestFirst", () => {
  it("puts the newest switch first and unknown dates last", () => {
    const sorted = sortNewestFirst([
      row("a", "Ann", "2026-11-01T00:00:00Z"),
      row("b", "Bob", null),
      row("c", "Cy", "2026-12-02T00:00:00Z"),
      row("d", "Abe", null),
    ]);
    expect(sorted.map((r) => r.jobberClientId)).toEqual(["c", "a", "d", "b"]);
  });
});

describe("buildTodoList", () => {
  it("leaves out customers already marked done", () => {
    const list = buildTodoList(
      [row("a", "Ann", "2026-11-01T00:00:00Z"), row("c", "Cy", "2026-12-02T00:00:00Z")],
      new Set(["a"])
    );
    expect(list.map((r) => r.jobberClientId)).toEqual(["c"]);
  });
});

describe("idsFromHereDown", () => {
  const list = [row("c", "Cy", "3"), row("a", "Ann", "2"), row("z", "Zed", "1")];
  it("returns the chosen customer and everyone older", () => {
    expect(idsFromHereDown(list, "a")).toEqual(["a", "z"]);
  });
  it("returns nothing for an unknown id", () => {
    expect(idsFromHereDown(list, "nope")).toEqual([]);
  });
});

describe("pickSwitchedAt", () => {
  it("prefers the invite date, then the payment method date", () => {
    expect(pickSwitchedAt("i", "p")).toBe("i");
    expect(pickSwitchedAt(null, "p")).toBe("p");
    expect(pickSwitchedAt(null, null)).toBeNull();
  });
});
