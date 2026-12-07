// Things done on My Day while the phone had no signal, saved on the phone
// (IndexedDB) until they can be sent. Browser-only: every function here
// expects to run in a client component, never on the server.
//
// Each item remembers who did it (userId), so if someone else signs in on
// the same phone before it syncs, it is not sent as them.

export type SavedPhoto = { name: string; type: string; blob: Blob };

export type QueuedAction =
  | { kind: "timer_start"; visitId: string; at: string }
  | { kind: "timer_stop"; visitId: string; at: string }
  | { kind: "complete"; visitId: string; at: string }
  | {
      kind: "note";
      visitId: string;
      clientId: string;
      note: string | null;
      photos: SavedPhoto[];
      // Set once the photos have been uploaded, so a retry does not upload
      // them again.
      uploadedPaths: string[] | null;
      at: string;
    }
  | { kind: "job_cost"; visitId: string; fields: [string, string][]; at: string }
  | { kind: "clock_in"; at: string }
  | { kind: "clock_out"; at: string };

export type QueueItem = {
  id?: number;
  userId: string | null;
  // Short description for the status bar ("Start timer, Smith").
  label: string;
  action: QueuedAction;
  attempts: number;
  lastError: string | null;
  // Gave up after repeated errors from the server (not signal problems).
  failed: boolean;
};

const DB_NAME = "vtr-offline";
const STORE = "queue";
export const QUEUE_CHANGED_EVENT = "vtr-queue-changed";

let currentUserId: string | null = null;

export function setOfflineUserId(id: string | null): void {
  currentUserId = id;
}

export function getOfflineUserId(): string | null {
  return currentUserId;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser cannot save offline changes."));
      return;
    }

    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();

  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function notifyChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_CHANGED_EVENT));
}

export async function enqueueAction(action: QueuedAction, label: string): Promise<void> {
  const item: QueueItem = {
    userId: currentUserId,
    label,
    action,
    attempts: 0,
    lastError: null,
    failed: false,
  };

  await withStore("readwrite", (store) => store.add(item));
  notifyChanged();
}

// Oldest first, which is the order they have to be sent in.
export async function listQueue(): Promise<QueueItem[]> {
  try {
    const items = await withStore<QueueItem[]>("readonly", (store) => store.getAll() as IDBRequest<QueueItem[]>);
    return items.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  } catch {
    return [];
  }
}

export async function updateQueueItem(item: QueueItem): Promise<void> {
  await withStore("readwrite", (store) => store.put(item));
  notifyChanged();
}

export async function removeQueueItem(id: number): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
  notifyChanged();
}

// Items this signed-in person still has waiting (failed ones included, so
// new taps keep queuing behind them and stay in order).
export async function pendingForCurrentUser(): Promise<QueueItem[]> {
  const items = await listQueue();
  return items.filter((item) => item.userId === currentUserId);
}

export async function pendingForVisit(visitId: string): Promise<QueueItem[]> {
  const items = await pendingForCurrentUser();
  return items.filter(
    (item) => "visitId" in item.action && item.action.visitId === visitId && !item.failed
  );
}

// Clock in/out taps still waiting on this phone (Timeclock page).
export async function pendingClockActions(): Promise<QueueItem[]> {
  const items = await pendingForCurrentUser();
  return items.filter(
    (item) => (item.action.kind === "clock_in" || item.action.kind === "clock_out") && !item.failed
  );
}
