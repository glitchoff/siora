import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { confirmUpload } from '#/lib/services/upload.ts'

export const Route = createFileRoute('/api/upload/confirm')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Sign in to upload files.' }, { status: 401 })
        }

        let body: {
          key?: string
          fileId?: string
          fileName?: string
          fileType?: string
          fileSize?: number
          threadId?: string
        }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const { key, fileId, fileName, fileType, fileSize, threadId } = body
        if (!key || !fileId || !fileName || !fileType || typeof fileSize !== 'number') {
          return Response.json({ error: 'Missing required fields.' }, { status: 400 })
        }

        const result = await confirmUpload(userId, key, fileId, fileName, fileType, fileSize, threadId)
        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status })
        }
        return Response.json({
          fileUrl: result.fileUrl,
          used: result.used,
          limit: result.limit,
          allowed: result.allowed,
        })
      },
    },
  },
})