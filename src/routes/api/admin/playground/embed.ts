/**
 * POST /api/admin/playground/embed — run an embedding-model test.
 *
 * GATED: `requireAdmin(request.headers)` runs before any AI module is loaded.
 * Anonymous -> 401, signed-in non-admin -> 403.
 *
 * Body:
 *   { model?: string, value: string }               -> { kind:'single', dims, embedding }
 *   { model?: string, values: string[] }            -> { kind:'batch', dims, embeddings }
 *
 * Never throws on a model failure — returns { error } so the playground can
 * render the failure inline instead of crashing.
 */
import { createFileRoute } from '@tanstack/react-router'

type EmbedBody =
  | { model?: string; value: string }
  | { model?: string; values: string[] }

export const Route = createFileRoute('/api/admin/playground/embed')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        let body: EmbedBody
        try {
          body = (await request.json()) as EmbedBody
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        try {
          const { embedText, embedTexts } = await import(
            '../../../../lib/ai/embedding-models'
          )

          if ('values' in body) {
            const values = body.values
            if (!values || values.length === 0) {
              return Response.json({ error: 'values must not be empty' }, { status: 400 })
            }
            const embeddings = await embedTexts(values, body.model)
            return Response.json({
              ok: true,
              kind: 'batch',
              dims: embeddings[0]?.length ?? 0,
              embeddings,
            })
          }

          if (!body.value) {
            return Response.json({ error: 'value must not be empty' }, { status: 400 })
          }
          const embedding = await embedText(body.value, body.model)
          return Response.json({
            ok: true,
            kind: 'single',
            dims: embedding.length,
            embedding,
          })
        } catch (err) {
          console.error('[api/admin/playground/embed]', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Run failed' },
            { status: 500 },
          )
        }
      },
    },
  },
})