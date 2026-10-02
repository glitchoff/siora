/**
 * Types for Start server routes.
 *
 * The runtime understands a `server: { handlers }` block on a file route, and
 * the Start plugin detects it by scanning the route source for that literal —
 * so route files must write it inline. The published route-options type does
 * not declare `server`, so route files build the block and cast it to the
 * real options type, keeping the handlers' request context typed.
 */

export interface ServerRouteContext {
  request: Request
  params: Record<string, string | undefined>
  /** Cloudflare bindings (available in the worker runtime). */
  env?: Record<string, unknown>
}

export type ServerRouteHandler = (
  ctx: ServerRouteContext,
) => Response | Promise<Response>

export type ServerRouteHandlers = Record<string, ServerRouteHandler>