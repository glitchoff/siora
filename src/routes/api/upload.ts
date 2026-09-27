import { createFileRoute } from '@tanstack/react-router'
import { getSession } from '#/lib/auth.ts'
import { requestUpload } from '#/lib/services/upload.ts'

export const Route = createFileRoute('/api/upload')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Sign in to upload files.' }, { status: 401 })
        }

        let body: { fileName?: string; fileType?: string; fileSize?: number; threadId?: string }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const { fileName, fileType, fileSize, threadId } = body
        if (!fileName || !fileType || typeof fileSize !== 'number') {
          return Response.json(
            { error: 'Missing required fields: fileName, fileType, fileSize.' },
            { status: 400 },
          )
        }

        let result
        try {
          result = await requestUpload(userId, fileName, fileType, fileSize, threadId)
        } catch (err) {
          console.error('[api/upload] error:', err)
          const msg = err instanceof Error ? err.message : 'Upload failed'
          return Response.json({ error: msg }, { status: 500 })
        }
        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status })
        }
        return Response.json({
          uploadUrl: result.uploadUrl,
          key: result.key,
          fileId: result.fileId,
        })
      },
    },
  },
})