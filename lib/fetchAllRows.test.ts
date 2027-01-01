import { describe, expect, it } from "vitest";
import { fetchAllRows } from "@/lib/fetchAllRows";

// A table of `size` rows that remembers which pages were asked for.
function table(size: number, failAt?: number) {
  const asked: number[] = [];
  let open = 0;
  let most = 0;
  const page = async (from: number, to: number) => {
    asked.push(from);
    most = Math.max(most, ++open);
    await new Promise((done) => setTimeout(done, from % 2000 ? 1 : 3));
    open -= 1;
    if (from === failAt) return { data: null, error: { message: "nope" } };
    return { data: Array.from({ length: Math.max(0, Math.min(size, to + 1) - from) }, (_, i) => from + i), error: null };
  };
  return { asked, page, most: () => most };
}

describe("fetchAllRows", () => {
  it("asks once for a list that fits", async () => {
    const t = table(999);
    expect((await fetchAllRows(t.page)).data).toHaveLength(999);
    expect(t.asked).toEqual([0]);
  });
  it("gets every row, in order, asking for later pages together", async () => {
    for (const size of [0, 1000, 1001, 4200, 5000, 12345]) {
      const t = table(size);
      const { data, error } = await fetchAllRows(t.page);
      expect(error).toBeNull();
      expect(data).toEqual(Array.from({ length: size }, (_, i) => i));
      expect(t.most()).toBeLessThanOrEqual(4);
    }
  });
  it("reports a page that fails", async () => {
    expect((await fetchAllRows(table(4200, 2000).page)).error?.message).toBe("nope");
  });
});
