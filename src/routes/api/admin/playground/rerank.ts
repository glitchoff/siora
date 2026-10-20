/**
 * POST /api/admin/playground/rerank — run a reranker-model test.
 *
 * GATED: `requireAdmin(request.headers)` runs before any AI module is loaded.
 *
 * Body:
 *   { model?: string, query: string, documents: string[] }
 *   { model?: string, query: string, documents: string[], topN?: number }
 *
 * Returns:
 *   { ok, rankings: [{ originalIndex, score, document }] }
 *
 * Never throws on a model failure — returns { error } so the playground can
 * render the failure inline instead of crashing.
 */
import { createFileRoute } from '@tanstack/react-router'

type RerankBody = {
  model?: string
  query: string
  documents: string[]
  topN?: number
}

export const Route = createFileRoute('/api/admin/playground/rerank')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        let body: RerankBody
        try {
          body = (await request.json()) as RerankBody
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        if (!body.query) {
          return Response.json({ error: 'query must not be empty' }, { status: 400 })
        }
        const documents = body.documents?.filter((d) => d.trim()) ?? []
        if (documents.length === 0) {
          return Response.json({ error: 'documents must not be empty' }, { status: 400 })
        }

        try {
          const { rerankDocuments } = await import('../../../../lib/ai/reranker-models')
          const rankings = await rerankDocuments(body.query, documents, {
            slug: body.model,
            topN: body.topN,
          })
          return Response.json({ ok: true, rankings })
        } catch (err) {
          console.error('[api/admin/playground/rerank]', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Run failed' },
            { status: 500 },
          )
        }
      },
    },
  },
})