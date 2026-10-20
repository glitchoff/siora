/**
 * GET /api/admin/playground — model catalogs for the admin playground.
 *
 * GATED: `requireAdmin(request.headers)` before any catalog module loads.
 * Returns just the serializable fields a picker needs — never the run helpers
 * (those are imported server-side inside the POST handlers).
 */
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/playground')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { EMBEDDING_MODELS } = await import('../../../lib/ai/embedding-models')
        const { IMAGE_MODELS } = await import('../../../lib/ai/image-models')
        const { RERANKER_MODELS } = await import('../../../lib/ai/reranker-models')
        const { DECISION_MODELS } = await import('../../../lib/ai/decision-provider')
        return Response.json({
          embedding: EMBEDDING_MODELS.map((m) => ({
            value: m.value,
            label: m.label,
            description: m.description,
            dimensions: m.dimensions,
            maxInputTokens: m.maxInputTokens,
            inputPrice: m.inputPrice,
            beta: m.beta ?? false,
          })),
          image: IMAGE_MODELS.map((m) => ({
            value: m.value,
            label: m.label,
            description: m.description,
            price: m.price,
            tier: m.tier ?? 'free',
            editing: m.editing ?? false,
            transport: m.transport,
          })),
          reranker: RERANKER_MODELS.map((m) => ({
            value: m.value,
            label: m.label,
            description: m.description,
            provider: m.provider,
            maxContextTokens: m.maxContextTokens,
            inputPrice: m.inputPrice,
          })),
          decision: DECISION_MODELS.map((m) => ({
            value: m.value,
            label: m.label,
            description: m.description,
            provider: m.provider,
            contextWindow: m.contextWindow,
            vision: m.vision,
            media: m.media ?? null,
            maxQuestions: m.maxQuestions,
            inputPrice: m.inputPrice,
          })),
        })
      },
    },
  },
})