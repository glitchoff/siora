/**
 * Admin allowlist — CLIENT-SAFE.
 *
 * This module must never import anything server-only: it is pulled into the
 * browser bundle by the admin sidebar and the `/admin` layout, and a static
 * server-only import here fails the build with an import-protection error.
 * The server-side gate lives in `admin/server.ts`.
 *
 * ── SECURITY MODEL ──
 *
 * `isAdminEmail` is a pure string compare with no knowledge of who is actually
 * signed in. It ships to the browser, so the allowlist is publicly readable and
 * the result is trivially forgeable from the console.
 *
 * IT IS A UI HINT, NOT A PERMISSION CHECK. It decides whether to paint a button
 * or bounce a route. It NEVER gates data — every read goes through
 * `assertAdmin()` in `admin/server.ts`, which re-derives the session from the
 * request cookie. If you are adding an admin query, that is the function you
 * need, and this one alone is not enough.
 */
import { ADMIN_EMAILS } from './admin-emails'

/** Lowercased + trimmed, so auth-email casing/whitespace can't lock you out. */
function normalize(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

/** True when `email` is on the admin allowlist. See the warning above. */
export function isAdminEmail(email: string | null | undefined): boolean {
  const e = normalize(email)
  return e.length > 0 && ADMIN_EMAILS.some((a) => a === e)
}

export { ADMIN_EMAILS }