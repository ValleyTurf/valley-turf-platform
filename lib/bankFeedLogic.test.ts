import { describe, expect, it } from "vitest";
import { explainGap, matchPosted, planStatuses, type BankTransaction, type StoredRow } from "./bankFeedLogic";

const row = (over: Partial<StoredRow> = {}): StoredRow => ({
  id: "r1", plaidId: "pend1", accountId: "visa", amount: 29.18, date: "2026-12-24", reviewed: true, name: "Walmart", status: "pending", ...over,
});
const tx = (over: Partial<BankTransaction> = {}): BankTransaction => ({
  id: "post1", accountId: "visa", amount: 29.18, date: "2026-12-26", pending: false, replaces: null, name: "Walmart", ...over,
});

describe("a pending charge that posts", () => {
  it("uses the bank's link, even when the amount changed", () => {
    const found = matchPosted([tx({ amount: 66.35, replaces: "pend1" })], [row({ amount: 1 })], new Set(["pend1"]));
    expect(found.get("post1")?.id).toBe("r1");
  });

  it("without a link, matches a removed charge for the same amount", () => {
    expect(matchPosted([tx()], [row()], new Set(["pend1"])).get("post1")?.id).toBe("r1");
  });

  it("leaves a second real purchase alone", () => {
    expect(matchPosted([tx()], [row()], new Set()).size).toBe(0);
    expect(matchPosted([tx({ amount: 29.19 })], [row()], new Set(["pend1"])).size).toBe(0);
    expect(matchPosted([tx({ accountId: "checking" })], [row()], new Set(["pend1"])).size).toBe(0);
    expect(matchPosted([tx({ date: "2027-01-20" })], [row()], new Set(["pend1"])).size).toBe(0);
  });

  it("pairs two same-price charges one to one", () => {
    const found = matchPosted(
      [tx({ id: "a", date: "2026-12-22" }), tx({ id: "b", date: "2026-12-26" })],
      [row({ id: "r1", plaidId: "p1", date: "2026-12-21" }), row({ id: "r2", plaidId: "p2", date: "2026-12-25" })],
      new Set(["p1", "p2"])
    );
    expect([found.get("a")?.id, found.get("b")?.id]).toEqual(["r1", "r2"]);
  });
});

describe("checking saved charges against the bank", () => {
  it("marks pending and posted", () => {
    const plan = planStatuses([row({ status: null }), row({ id: "r2", plaidId: "post2", status: null })], [tx({ id: "pend1", pending: true }), tx({ id: "post2" })]);
    expect(plan?.statuses).toEqual([{ rowId: "r1", status: "pending" }, { rowId: "r2", status: "posted" }]);
  });

  it("clears up a double, keeping the reviewed one", () => {
    const plan = planStatuses([row(), row({ id: "r2", plaidId: "post1", reviewed: false, status: "posted" })], [tx()]);
    expect(plan).toEqual({ statuses: [], become: [{ rowId: "r1", tx: tx(), extraRowId: "r2" }], drop: [] });
  });

  it("drops the old copy when the posted one was reviewed too", () => {
    const plan = planStatuses([row(), row({ id: "r2", plaidId: "post1", status: "posted" })], [tx()]);
    expect(plan).toEqual({ statuses: [], become: [], drop: ["r1"] });
  });

  it("repairs a charge whose posted copy was deleted by hand", () => {
    expect(planStatuses([row()], [tx()])?.become).toEqual([{ rowId: "r1", tx: tx(), extraRowId: null }]);
  });

  it("marks one the bank dropped, without deleting it", () => {
    expect(planStatuses([row()], [tx({ amount: 5 })])).toEqual({ statuses: [{ rowId: "r1", status: "gone" }], become: [], drop: [] });
  });

  it("keeps two real purchases of the same price", () => {
    const rows = [row({ plaidId: "a", status: "posted" }), row({ id: "r2", plaidId: "b", status: "posted" })];
    expect(planStatuses(rows, [tx({ id: "a" }), tx({ id: "b" })])).toEqual({ statuses: [], become: [], drop: [] });
  });

  it("changes nothing when the bank's list looks cut short", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row({ id: `r${i}`, plaidId: `p${i}`, amount: i + 1 }));
    expect(planStatuses(rows, [tx({ id: "p0" })])).toBeNull();
  });
});

describe("which pending charges the bank isn't counting", () => {
  it("finds the ones that add up to the gap", () => {
    expect(explainGap(29.18, [66.35, 123.98, 29.18])).toEqual([2]);
    expect(explainGap(95.53, [66.35, 123.98, 29.18])).toEqual([0, 2]);
    expect(explainGap(219.51, [66.35, 123.98, 29.18])).toEqual([0, 1, 2]);
  });
  it("is empty when the bank already counts them, null when they don't explain it", () => {
    expect(explainGap(0, [66.35])).toEqual([]);
    expect(explainGap(10, [66.35])).toBeNull();
    expect(explainGap(10, [])).toBeNull();
  });
  it("handles refunds that are pending", () => {
    expect(explainGap(-20, [-20, 50])).toEqual([0]);
  });
});
