/**
 * The admin allowlist — the single source of truth, safe to import anywhere.
 *
 * Kept in its own leaf module with zero imports so that both halves of the admin
 * gate can share it without dragging anything server-only into the client
 * bundle: `lib/admin.ts` (client-safe predicate) and `lib/admin/server.ts`
 * (session check) both read from here.
 *
 * Values are compared lowercased — see `normalize()` in `lib/admin.ts`.
 */
export const ADMIN_EMAILS = ['***REMOVED***'] as const