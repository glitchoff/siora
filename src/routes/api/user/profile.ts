import { createFileRoute } from '@tanstack/react-router'

/**
 * /api/user/profile — update the caller's display name.
 *
 * PATCH → { user } with the fields the client stores, or { error }.
 *
 * The name is what the new-chat greeting says ("Still pulling at that thread,
 * Abhay?"), so this is the one profile field worth exposing. Email is
 * deliberately not editable here: it is the identity Better Auth signs in with,
 * and changing it needs a verification round-trip, not a PATCH.
 *
 * NOTE (spa: true): server-only deps are imported dynamically inside handlers.
 */
export const Route = createFileRoute('/api/user/profile')({
  server: {
    handlers: {
      PATCH: async ({ request }: { request: Request }) => {
        const { getSession, getAuth } = await import('#/lib/auth')
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { name?: unknown }
        try {
          body = (await request.json()) as { name?: unknown }
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        if (typeof body.name !== 'string') {
          return Response.json({ error: 'Name is required' }, { status: 400 })
        }

        // Collapse whitespace so "  Abhay   Kumar " and "Abhay Kumar" are the
        // same name, and cap it — the greeting is a single display line, and an
        // unbounded name would wrap the whole new-chat page.
        const name = body.name.trim().replace(/\s+/g, ' ')

        // Guardrails. The client also caps at 60, but the API is the boundary:
        // anything reaching it directly gets the same rules.
        //  - min 1: an empty name would render as the anon "User" fallback and
        //    look like the rename silently failed.
        //  - max 60: the greeting is a display line; longer wraps the page.
        //  - no control characters: newlines/tabs would break the heading layout
        //    and could be used to smuggle formatting into other surfaces.
        if (name.length < 1) {
          return Response.json({ error: 'Name cannot be empty' }, { status: 400 })
        }
        if (name.length > 60) {
          return Response.json({ error: 'Name must be 60 characters or fewer' }, { status: 400 })
        }
        if (/[\u0000-\u001f\u007f]/.test(name)) {
          return Response.json({ error: 'Name contains invalid characters' }, { status: 400 })
        }

        try {
          const instance = await getAuth()
          await instance.api.updateUser({
            body: { name },
            headers: request.headers,
          })

          // Re-read the row so the client gets exactly what was stored, not what
          // it asked for. A future field transform would otherwise desync.
          const fresh = await getSession(request.headers)
          const u = fresh?.user
          if (!u) return Response.json({ error: 'Session expired' }, { status: 401 })

          return Response.json({
            user: {
              id: u.id,
              name: u.name,
              email: u.email,
              emailVerified: u.emailVerified,
              image: u.image ?? null,
              createdAt: u.createdAt,
              updatedAt: u.updatedAt,
            },
          })
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not update name'
          return Response.json({ error: msg }, { status: 400 })
        }
      },
    },
  },
})
