import { describe, expect, it } from "vitest";
import { inBatches } from "./inBatches";

describe("inBatches", () => {
  it("covers every item, in order, never more than the limit at once", async () => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    let running = 0;
    let most = 0;
    const results = await inBatches(items, 4, 3, async (batch) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 6 - (batch[0] % 5)));
      running--;
      return batch;
    });
    expect(results.flat()).toEqual(items);
    expect(results).toHaveLength(7);
    expect(most).toBeLessThanOrEqual(3);
  });

  it("does nothing for an empty list", async () => {
    expect(await inBatches([], 4, 3, async () => 1)).toEqual([]);
  });
});
