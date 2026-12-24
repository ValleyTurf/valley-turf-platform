import { describe, expect, it } from "vitest";
import { statusFromRows } from "./sessionStatus";

const person = { name: "Pat", email: "pat@example.com", role: "staff", active: true };

describe("statusFromRows", () => {
  it("lets an active login through with its current role", () => {
    expect(statusFromRows([{ ...person, role: "manager" }])).toEqual({
      state: "ok",
      name: "Pat",
      email: "pat@example.com",
      role: "manager",
    });
  });
  it("shuts out a login that was turned off or deleted", () => {
    expect(statusFromRows([{ ...person, active: false }])).toEqual({ state: "revoked" });
    expect(statusFromRows([])).toEqual({ state: "revoked" });
  });
  it("doesn't sign anyone out over an answer it can't read", () => {
    expect(statusFromRows({ message: "boom" })).toEqual({ state: "unknown" });
  });
});
