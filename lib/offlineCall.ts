// Helpers for "try it now, or save it on the phone if there is no signal".
// Browser-only.

export class NoSignalError extends Error {
  constructor() {
    super("No signal");
  }
}

// navigator.onLine is only trustworthy when it says false.
export function definitelyOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

// Weak signal can leave a request hanging for a minute or more; past this
// the change is saved on the phone instead. Every action sent from the
// queue is safe to send twice, so a slow request that does land later is
// not a problem.
const NETWORK_TIMEOUT_MS = 15_000;

export function withNetworkTimeout<T>(promise: Promise<T>, ms = NETWORK_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new NoSignalError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

const NETWORK_MESSAGES = ["failed to fetch", "load failed", "networkerror", "network request failed", "network error", "fetch failed", "the internet connection appears to be offline"];

export function isNetworkMessage(message: string | null | undefined): boolean {
  const lower = (message ?? "").toLowerCase();
  return NETWORK_MESSAGES.some((text) => lower.includes(text));
}

export function isNetworkFailure(error: unknown): boolean {
  if (error instanceof NoSignalError) return true;
  if (definitelyOffline()) return true;
  if (error instanceof TypeError) return true;
  return isNetworkMessage(error instanceof Error ? error.message : String(error));
}
