/**
 * Avatar overrides.
 *
 * The avatar has three sources, in precedence order:
 *
 * 1. `local` — an image the user picked on this device. Lives in IndexedDB as
 *    a Blob, so a 4 MB photo costs 4 MB and comes back without base64 parsing.
 *    Device-scoped on purpose: it never uploads, so it is the option for people
 *    who do not want a photo on a server at all.
 * 2. `url` — a remote image URL, stored in `user.image` through the profile API.
 *    Portable across devices, which is what most people want.
 * 3. `gummy` — the hide option. Deliberately not an empty circle: a blank
 *    avatar reads as a broken image, and "hide my photo" should look like a
 *    choice, not a failure.
 *
 * `null` for all three means the account's own default (DiceBear initial face).
 */
const DB_NAME = 'siora'
const DB_VERSION = 1
const STORE = 'avatars'
const KEY = 'local'

export type AvatarMode = 'default' | 'url' | 'local' | 'gummy'

/** What the settings screen shows and what the header renders. */
export interface AvatarSettings {
  mode: AvatarMode
  /** The remote URL, when `mode === 'url'`. */
  url: string | null
}

const MODE_KEY = 'siora-avatar:mode'
const URL_KEY = 'siora-avatar:url'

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

/** The local override image, if one is stored on this device. */
export async function readLocalAvatar(): Promise<Blob | null> {
  try {
    const value = await tx<unknown>('readonly', (s) => s.get(KEY) as IDBRequest<unknown>)
    return value instanceof Blob ? value : null
  } catch {
    // Private mode, quota, blocked storage: the page works without it.
    return null
  }
}

export async function writeLocalAvatar(blob: Blob): Promise<void> {
  await tx('readwrite', (s) => s.put(blob, KEY))
}

export async function clearLocalAvatar(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(KEY))
  } catch {
    // Nothing to clear, or storage is unavailable.
  }
}

/** Which source to use. `localStorage` is enough: two short strings. */
export function readAvatarSettings(): AvatarSettings {
  if (typeof localStorage === 'undefined') return { mode: 'default', url: null }
  try {
    const mode = localStorage.getItem(MODE_KEY)
    const url = localStorage.getItem(URL_KEY)
    if (mode === 'url' || mode === 'local' || mode === 'gummy' || mode === 'default') {
      return { mode, url }
    }
    return { mode: 'default', url: null }
  } catch {
    return { mode: 'default', url: null }
  }
}

export function writeAvatarSettings(settings: AvatarSettings): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(MODE_KEY, settings.mode)
    if (settings.url) localStorage.setItem(URL_KEY, settings.url)
    else localStorage.removeItem(URL_KEY)
    // The header reads this synchronously on mount, so tell it to re-read.
    window.dispatchEvent(new Event(AVATAR_CHANGED_EVENT))
  } catch {
    // Storage unavailable; the choice just will not persist.
  }
}

/** Fired after a change so the header can re-render without a reload. */
export const AVATAR_CHANGED_EVENT = 'siora-avatar-changed'

/**
 * Resolves what to show. Returns a URL string, or `null` when the account
 * default should be used. Object URLs for local blobs are the caller's to
 * revoke — this returns the blob so the caller owns the lifetime.
 */
export async function resolveAvatar(): Promise<
  { kind: 'url'; value: string } | { kind: 'local'; blob: Blob } | { kind: 'gummy' } | null
> {
  const settings = readAvatarSettings()
  if (settings.mode === 'gummy') return { kind: 'gummy' }
  if (settings.mode === 'url' && settings.url) return { kind: 'url', value: settings.url }
  if (settings.mode === 'local') {
    const blob = await readLocalAvatar()
    if (blob) return { kind: 'local', blob }
  }
  return null
}

/** A URL is only accepted if it parses and is http(s). */
export function isAcceptableAvatarUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}
