import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { listUploads } from '#/lib/db/uploads.ts'

export const Route = createFileRoute('/api/uploads')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const url = new URL(request.url)
        const cursor = url.searchParams.get('cursor')
        const limit = Number(url.searchParams.get('limit')) || 20

        const result = await listUploads(userId, { limit, cursor })
        return Response.json({ uploads: result.uploads, nextCursor: result.nextCursor })
      },
    },
  },
})