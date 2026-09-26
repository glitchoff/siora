import { createFileRoute } from '@tanstack/react-router'

/** Session-aware identity. Reads the better-auth cookie from the request: a
 *  signed-in user is returned when present, otherwise an anonymous profile.
 *  Never errors — the app degrades to the anon (guest) experience. */
export const Route = createFileRoute('/api/me')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getSession } = await import('#/lib/auth')

        try {
          const session = await getSession(request.headers)

          if (session) {
            const { id, name, email, emailVerified, image, createdAt, updatedAt } = session.user
            return Response.json({ user: { id, name, email, emailVerified, image, createdAt, updatedAt } })
          }
        } catch {
          // fall through to anon
        }

        const now = new Date().toISOString()
        return Response.json({
          user: {
            id: 'demo',
            name: 'User',
            email: 'anon@sioralabs.com',
            emailVerified: true,
            anon: true,
            createdAt: now,
            updatedAt: now,
          },
        })
      },
    },
  },
})