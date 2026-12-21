// Starts a read now so it runs alongside others, and lets the page await
// it later. Without the no-op catch, a read that fails while the page is
// still waiting on something else (or returns early) logs an "unhandled
// rejection". Awaiting the returned promise still throws on error.
export function startEarly<T>(promise: PromiseLike<T>): Promise<T> {
  const p = Promise.resolve(promise);
  p.catch(() => {});
  return p;
}
