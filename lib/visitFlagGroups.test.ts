import { expect, it } from "vitest";
import { groupVisitFlags } from "@/lib/visitFlagGroups";

it("puts visits with the same problem on one line, newest first", () => {
  const groups = groupVisitFlags([
    { visitId: "a", startAt: "2026-10-01", flags: ["No photos"] },
    { visitId: "b", startAt: "2026-12-01", flags: ["No photos", "Low margin"] },
    { visitId: "c", startAt: "2026-11-01", flags: [] },
  ]);
  expect(groups.map((group) => [group.flag, group.visits.map((visit) => visit.visitId)])).toEqual([["No photos", ["b", "a"]], ["Low margin", ["b"]]]);
});
