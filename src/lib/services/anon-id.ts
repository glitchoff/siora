/**
 * Stable anonymous visitor id — CLIENT SIDE.
 *
 * A guest has no account, so PostHog's default anonymous `distinct_id` is the
 * only thing linking their visits together. That id normally persists on its
 * own, but the app called `posthog.reset()` whenever a demo session appeared,
 * which threw it away and made one returning visitor look like several people.
 *
 * This module owns its own id instead, stored in BOTH localStorage and a
 * cookie:
 *  - localStorage is the fast path;
 *  - the cookie is the fallback for contexts where localStorage throws
 *    (Safari private browsing, blocked third-party storage) and it is the copy
 *    that can be read server-side if this ever needs to join with a request.
 *
 * The `anon_` prefix is deliberate: it makes guest ids visually distinct from
 * real user ids in PostHog, so an `anon_…` row is never mistaken for an account.
 */

const STORAGE_KEY = 'siora_anon_id'
const COOKIE_NAME = 'siora_anon_id'
/** ~2 years. Long enough to recognise a returning guest. */
const MAX_AGE_DAYS = 730

/** Accept only ids we minted — never trust whatever is sitting in storage. */
function isValidId(value: unknown): value is string {
  return typeof value === 'string' && /^anon_[0-9a-f-]{8,}$/i.test(value)
}

function readCookie(): string | null {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]*)`),
    )
    const value = match?.[1]
    return isValidId(value) ? value : null
  } catch {
    return null
  }
}

function writeCookie(id: string): void {
  try {
    const expires = new Date(Date.now() + MAX_AGE_DAYS * 86400_000).toUTCString()
    document.cookie = `${COOKIE_NAME}=${id}; path=/; max-age=${MAX_AGE_DAYS}; expires=${expires}; SameSite=Lax`
  } catch {
    /* cookies unavailable — localStorage copy is still there */
  }
}

function generate(): string {
  const uuid =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`
  return `anon_${uuid}`
}

/**
 * The visitor's stable id, created on first call and reused from then on.
 *
 * Returns null when there is no usable storage AND no document (i.e. during
 * SSR), so callers can simply skip tracking rather than sending an id that
 * changes between render and hydration.
 */
export function getAnonId(): string | null {
  if (typeof document === 'undefined') return null

  // localStorage first: it survives longer than a session cookie and is the
  // copy PostHog itself will not touch.
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (isValidId(stored)) return stored
  } catch {
    /* private mode / storage blocked — fall through to the cookie */
  }

  const fromCookie = readCookie()
  if (fromCookie) {
    try {
      window.localStorage.setItem(STORAGE_KEY, fromCookie)
    } catch {
      /* nothing else to do; the cookie is enough to keep it stable */
    }
    return fromCookie
  }

  const fresh = generate()
  writeCookie(fresh)
  try {
    window.localStorage.setItem(STORAGE_KEY, fresh)
  } catch {
    /* cookie-only persistence */
  }
  return fresh
}

/**
 * Forget the stored id.
 *
 * Only useful for testing or a "reset my data" control — there is no automatic
 * expiry, because that would silently fragment a returning visitor.
 */
export function clearAnonId(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  try {
    document.cookie = `${COOKIE_NAME}=; path=/; max-age=0`
  } catch {
    /* ignore */
  }
}