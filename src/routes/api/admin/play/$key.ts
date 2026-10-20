/**
 * GET /api/admin/play/$key — serve a playground-generated image from R2.
 *
 * GATED: `requireAdmin(request.headers)`. The R2 bucket is not public, so the
 * browser can't hit the object URL directly — this route streams the bytes back
 * with the correct content type instead.
 *
 * The `key` param is the full object key under `admin/play/...`; the route
 * prepends `admin/play/` so callers pass only the filename.
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/play/$key')({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { key: string } }) => {
        const { requireAdmin, adminError } = await import('../../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const filename = params.key?.trim()
        if (!filename) return Response.json({ error: 'Missing key' }, { status: 400 })
        if (!/^[0-9a-f-]+\.(png|jpg|jpeg|webp)$/i.test(filename)) {
          return Response.json({ error: 'Invalid key' }, { status: 400 })
        }

        const { getBindings } = await import('#/lib/bindings')
        const b = await getBindings()
        if (!b.R2) return Response.json({ error: 'R2 binding missing' }, { status: 500 })

        const key = `admin/play/${filename}`
        const object = await b.R2.get(key)
        if (!object) {
          return Response.json({ error: 'Image not found' }, { status: 404 })
        }

        return new Response(object.body, {
          headers: {
            'Content-Type': object.httpMetadata?.contentType ?? 'image/png',
            'Cache-Control': 'private, max-age=3600',
          },
        })
      },
    },
  },
})