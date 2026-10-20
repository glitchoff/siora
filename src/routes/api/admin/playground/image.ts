/**
 * POST /api/admin/playground/image — run an image-model test, save to R2.
 *
 * GATED: `requireAdmin(request.headers)` before any AI module loads.
 *
 * Body:
 *   {
 *     model?: string,
 *     prompt: string,
 *     size?: string,            // "{width}x{height}"
 *     steps?: number,
 *     seed?: number,
 *     negativePrompt?: string,  // Phoenix
 *     images?: [{ base64, mimeType? }]   // editing reference images (up to 4)
 *   }
 *
 * Returns:
 *   { ok, filename, key, url?, size }  — `filename` feeds the gated
 *   /api/admin/play/$key serve route when the bucket is not public.
 *
 * Never throws on a model failure — returns { error } so the playground can
 * render the failure inline instead of crashing.
 */
import { createFileRoute } from '@tanstack/react-router'

type RefImage = { base64: string; mimeType?: string }

type ImageBody = {
  model?: string
  prompt: string
  size?: string
  steps?: number
  seed?: number
  negativePrompt?: string
  images?: RefImage[]
}

export const Route = createFileRoute('/api/admin/playground/image')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        let body: ImageBody
        try {
          body = (await request.json()) as ImageBody
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.prompt) {
          return Response.json({ error: 'prompt must not be empty' }, { status: 400 })
        }

        try {
          const { generateImageAsset, saveImageToR2 } = await import(
            '../../../../lib/ai/image-models'
          )

          const images = (body.images ?? [])
            .filter((r) => r.base64)
            .map((r) => ({
              data: base64ToBytes(r.base64),
              mimeType: r.mimeType ?? 'image/png',
            }))

          const { uint8Array, mimeType } = await generateImageAsset({
            slug: body.model,
            prompt: body.prompt,
            size: body.size,
            steps: body.steps,
            seed: body.seed,
            negativePrompt: body.negativePrompt,
            images: images.length ? images : undefined,
          })

          const saved = await saveImageToR2(uint8Array, mimeType)
          return Response.json({
            ok: true,
            filename: saved.filename,
            key: saved.key,
            size: uint8Array.byteLength,
          })
        } catch (err) {
          console.error('[api/admin/playground/image]', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Run failed' },
            { status: 500 },
          )
        }
      },
    },
  },
})

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes('base64,') ? b64.split('base64,')[1] : b64
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}