// Pure planning logic for the Jobber payment-fee sync, so each daily run
// only looks at NEW payment records instead of re-reading the whole
// history (the full re-read outgrew the function time limit and left the
// sync stuck "running" from Oct 13 on). No database access here.
//
// Jobber does not document which way paymentRecords is sorted, so a full
// scan works it out from the data (first vs last entry date) and records
// it. Newest-first lists are read from the top until a page has nothing
// new; oldest-first lists resume from the cursor saved at the end of the
// last run. A full scan is repeated weekly to catch any fee Jobber later
// corrects on an older record.

export type ListOrder = "newest_first" | "oldest_first" | "unknown";

export type PaymentFeeSyncMeta = {
  order?: ListOrder | null;
  endCursor?: string | null;
  fullScanAt?: string | null;
};

export const FULL_SCAN_EVERY_DAYS = 7;

export function detectOrder(
  firstEntryDate: string | null,
  lastEntryDate: string | null
): ListOrder {
  if (!firstEntryDate || !lastEntryDate) return "unknown";

  const first = new Date(firstEntryDate).getTime();
  const last = new Date(lastEntryDate).getTime();

  if (Number.isNaN(first) || Number.isNaN(last) || first === last) return "unknown";

  return first > last ? "newest_first" : "oldest_first";
}

export type SyncPlan = {
  mode: "full" | "incremental";
  startCursor: string | null;
  order: ListOrder | null;
  fullScanAt: string | null;
};

export function planSync(
  previous: PaymentFeeSyncMeta | null | undefined,
  now: Date = new Date()
): SyncPlan {
  const order = previous?.order ?? null;
  const fullScanAt = previous?.fullScanAt ?? null;

  const full: SyncPlan = { mode: "full", startCursor: null, order, fullScanAt };

  if (!previous || !order || order === "unknown" || !fullScanAt) return full;

  const scannedMs = new Date(fullScanAt).getTime();
  if (Number.isNaN(scannedMs)) return full;

  const ageDays = (now.getTime() - scannedMs) / 86_400_000;
  if (ageDays >= FULL_SCAN_EVERY_DAYS) return full;

  if (order === "oldest_first") {
    if (!previous.endCursor) return full;
    return { mode: "incremental", startCursor: previous.endCursor, order, fullScanAt };
  }

  return { mode: "incremental", startCursor: null, order, fullScanAt };
}

export type StoredFee = {
  amount: number;
  fee_amount: number;
  surcharge_amount: number;
};

function same(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

// True when the stored row already matches what Jobber just returned.
export function isUnchanged(
  stored: StoredFee | undefined,
  incoming: StoredFee
): boolean {
  if (!stored) return false;

  return (
    same(stored.amount, incoming.amount) &&
    same(stored.fee_amount, incoming.fee_amount) &&
    same(stored.surcharge_amount, incoming.surcharge_amount)
  );
}

// Newest-first incremental runs stop after this many pages in a row with
// nothing new or changed.
export const STOP_AFTER_UNCHANGED_PAGES = 2;
