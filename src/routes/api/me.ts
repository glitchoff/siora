import { createFileRoute } from '@tanstack/react-router'
import { getServerSession } from '#/lib/auth'

export const Route = createFileRoute('/api/me')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const session = await getServerSession()

          if (!session) {
            return Response.json({ error: 'Unauthorized', anon: true }, { status: 401 })
          }

          const { id, name, email, emailVerified, image, createdAt, updatedAt } = session.user

          return Response.json({ user: { id, name, email, emailVerified, image, createdAt, updatedAt } })
        } catch {
          return Response.json({ error: 'Internal Server Error' }, { status: 500 })
        }
      },
    },
  },
})
