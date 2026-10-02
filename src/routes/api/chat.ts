/**
 * POST /api/chat — orchestrator that delegates generation to the thread's DO.
 *
 * The Worker validates the request (prepareChatRequest), then forwards it to
 * the ChatGeneration DO named by threadId. The DO's /start sets status=running
 * and begins generation; this route AWAITS /start so the client's WebSocket
 * connect always lands on a live stream.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { prepareChatRequest } from '#/lib/chat/prepare-request.ts'

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ 'cloudflare:workers')
    return ((mod.env as unknown as Env).CHAT_GENERATION as DurableObjectNamespace) ?? null
  } catch {
    return null
  }
}

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const prepared = await prepareChatRequest(request)
        if ('error' in prepared) return prepared.error

        const { threadId } = prepared
        if (!threadId) {
          return Response.json({ error: 'Missing threadId' }, { status: 400 })
        }

        const binding = await getChatGenerationBinding()
        if (!binding) {
          console.error('[api/chat] CHAT_GENERATION binding missing')
          return Response.json({ error: 'Server misconfiguration' }, { status: 500 })
        }

        // The DO re-validates via prepareChatRequest on the synthetic request;
        // headers carry the session cookie for auth.
        const doStub = binding.get(binding.idFromName(threadId))
        const doRequest = new Request('https://chat-generate.internal/start', {
          method: 'POST',
          headers: request.headers,
          body: JSON.stringify(prepared.body),
        })

        const startRes = await doStub.fetch(doRequest)
        if (!startRes.ok) {
          const err = await startRes.json().catch(() => ({ error: 'Generation failed to start' }))
          return Response.json(err, { status: startRes.status })
        }

        return Response.json({ ok: true }, { status: 202 })
      },
    },
  },
})