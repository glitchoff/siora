/**
 * Admin session gate — SERVER ONLY.
 *
 * IMPORTANT: do not import this from a component, layout or `beforeLoad`. It
 * reaches for the session cookie, and the import-protection plugin rejects it in
 * the client environment. Client code imports the predicate `isAdminEmail` from
 * `#/lib/admin` instead, which is a pure string compare.
 *
 * Note this project runs `spa: { enabled: true }`, so pages are not
 * server-rendered and any client-side gate is advisory only. This module is the
 * actual boundary.
 *
 * ── Why the gate is per-request rather than on the route ──
 *
 * Every route here passes its own `request` in. That's deliberate: `/api/me`
 * and `/api/billing/portal` do the same, and it avoids depending on an ambient
 * request that isn't available in every execution context. The handler ctx is
 * always right there, so use it.
 */
import { isAdminEmail } from './admin.ts'
import { getBindings } from './bindings.ts'

export type AdminCheck =
  | { ok: true; adminId: string; adminEmail: string }
  | { ok: false; status: 401 | 403 }

/**
 * Resolve the caller from the session cookie.
 *
 * Fails CLOSED: a missing, malformed or unreadable cookie is never an admin.
 * `getSession` is imported dynamically because better-auth pulls in server-only
 * crypto/DB code that must not reach the client bundle.
 */
export async function requireAdmin(
  headers: Headers,
): Promise<AdminCheck> {
  const { getSession } = await import('./auth.ts')

  let session: Awaited<ReturnType<typeof getSession>> | undefined
  try {
    session = await getSession(headers)
  } catch {
    return { ok: false, status: 403 }
  }

  const user = session?.user
  if (!user?.id) return { ok: false, status: 401 }
  const bindings = await getBindings().catch(() => null)
  const runtimeAdmins = (bindings?.ADMIN_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  const isRuntimeAdmin = runtimeAdmins.includes((user.email ?? '').trim().toLowerCase())
  if (!isAdminEmail(user.email) && !isRuntimeAdmin) return { ok: false, status: 403 }
  return { ok: true, adminId: user.id, adminEmail: user.email }
}

/** The standard JSON body + status for a failed gate. */
export function adminError(status: 401 | 403): Response {
  return Response.json(
    { error: status === 401 ? 'Sign in required' : 'Forbidden' },
    { status },
  )
}