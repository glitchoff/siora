/**
 * Custom background storage.
 *
 * The picked image lives in IndexedDB, not `localStorage`. Two reasons:
 *
 * - Size. `localStorage` holds about 5 MB per origin and stores strings, so an
 *   image has to be base64, which is a third larger than the file. IndexedDB
 *   stores the `Blob` as-is, so a 6 MB photo costs 6 MB.
 * - Speed. Reading a base64 string back and re-parsing it on every mount is
 *   work; an IndexedDB blob comes back as a blob, and an object URL is cheap.
 *
 * One record, one key. There is no version history to keep: picking a new
 * image replaces the old one.
 */
const DB_NAME = 'siora'
const DB_VERSION = 1
const STORE = 'backgrounds'
const KEY = 'custom'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open storage'))
  })
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode)
        const req = run(transaction.objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error ?? new Error('Storage request failed'))
        transaction.oncomplete = () => db.close()
      }),
  )
}

export async function readCustomBackground(): Promise<Blob | null> {
  try {
    const value = await tx<unknown>('readonly', (s) => s.get(KEY) as IDBRequest<unknown>)
    return value instanceof Blob ? value : null
  } catch {
    // Private mode, quota, blocked storage: the page works without it.
    return null
  }
}

export async function writeCustomBackground(blob: Blob): Promise<void> {
  await tx('readwrite', (s) => s.put(blob, KEY))
}

export async function clearCustomBackground(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(KEY))
  } catch {
    // Nothing to clear, or storage is unavailable.
  }
}
