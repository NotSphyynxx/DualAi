/** A thin promise layer over IndexedDB. Everything stays on the user's computer. */

const STORES = ['projects', 'media'] as const;
type StoreName = (typeof STORES)[number];

export function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error ?? new Error('Database request failed'));
  });
}

export function openDatabase(name = 'dual-ai'): Promise<IDBDatabase> {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => {
    for (const store of STORES) opening.result.createObjectStore(store);
  };
  return request(opening);
}

/**
 * Runs `work` in one transaction: either everything in it is saved, or nothing is.
 * `work` may only await requests of this transaction, otherwise it closes early.
 */
export async function transaction<T>(
  database: IDBDatabase,
  mode: 'readonly' | 'readwrite',
  work: (stores: Record<StoreName, IDBObjectStore>) => Promise<T>,
): Promise<T> {
  const running = database.transaction(STORES, mode);
  const finished = new Promise<void>((resolve, reject) => {
    running.oncomplete = () => resolve();
    running.onabort = () => reject(running.error ?? new Error('Database transaction aborted'));
  });
  // Reported through `work` when that is what failed.
  finished.catch(() => undefined);
  try {
    const result = await work({
      projects: running.objectStore('projects'),
      media: running.objectStore('media'),
    });
    await finished;
    return result;
  } catch (error) {
    try {
      running.abort();
    } catch {
      // Already finished.
    }
    throw error;
  }
}
