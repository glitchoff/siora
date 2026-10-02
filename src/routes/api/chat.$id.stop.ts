/**
 * POST /api/chat/$id/stop — aborts the thread's active generation.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ 'cloudflare:workers')
    return ((mod.env as unknown as Env).CHAT_GENERATION as DurableObjectNamespace) ?? null
  } catch {
    return null
  }
}

export const Route = createFileRoute('/api/chat/$id/stop')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const { id: threadId } = params
        if (!threadId) {
          return Response.json({ error: 'Missing thread id' }, { status: 400 })
        }

        const binding = await getChatGenerationBinding()
        if (!binding) {
          return Response.json({ error: 'Server misconfiguration' }, { status: 500 })
        }

        const stub = binding.get(binding.idFromName(threadId))
        const stopRes = await stub.fetch(new Request('https://internal/stop', { method: 'POST' }))
        const result = await stopRes.json().catch(() => ({ success: false }))

        return Response.json(result)
      },
    },
  },
})