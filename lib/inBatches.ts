// Splits `items` into groups of `size` and runs `load` on up to `atOnce`
// groups at the same time. Results come back in order.
export async function inBatches<T, R>(
  items: T[],
  size: number,
  atOnce: number,
  load: (batch: T[]) => Promise<R>
): Promise<R[]> {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));

  const results: R[] = new Array(batches.length);
  let next = 0;
  async function worker() {
    while (next < batches.length) {
      const index = next++;
      results[index] = await load(batches[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, batches.length) }, worker));
  return results;
}
