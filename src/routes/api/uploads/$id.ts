import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { deleteUploadRecord } from '#/lib/db/uploads.ts'
import { getR2Client } from '#/lib/r2.ts'

export const Route = createFileRoute('/api/uploads/$id')({
  server: {
    handlers: {
      DELETE: async ({ request, params }: { request: Request; params: { id: string } }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const id = params.id?.trim()
        if (!id) {
          return Response.json({ error: 'Missing id' }, { status: 400 })
        }

        const existing = await deleteUploadRecord(userId, id)
        if (!existing) {
          return Response.json({ error: 'File not found' }, { status: 404 })
        }

        // Best-effort R2 cleanup — the DB record is the source of truth.
        try {
          const client = await getR2Client()
          await client.deleteObject(existing.fileKey)
        } catch {
          // ignore — orphan object cleanup is non-critical
        }

        return Response.json({ success: true })
      },
    },
  },
})