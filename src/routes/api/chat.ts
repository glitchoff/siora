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
import {
  prepareChatRequest,
  COUNTRY_HEADER,
  INTERNAL_USER_ID_HEADER,
} from '#/lib/chat/prepare-request.ts'
import { streamGuestGeneration } from '#/lib/chat/guest-generation.ts'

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

        // A guest owns nothing — no thread row, no history, no transcript — so
        // there is nothing for a Durable Object to host. Stream straight back
        // from the Worker instead. See `#/lib/chat/guest-generation` for why
        // this is the right boundary and what the DO route cost guests.
        if (prepared.isAnon) {
          return streamGuestGeneration(prepared)
        }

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
        // headers carry the session cookie for auth. `request.cf` does NOT
        // survive that hop — the synthetic Request is built from headers only —
        // so the country is captured here and forwarded explicitly.
        const headers = new Headers(request.headers)
        // Defense in depth: the internal userId header is a server-only
        // trust signal (see INTERNAL_HOST in prepare-request). Never forward
        // a client-supplied one into the DO.
        headers.delete(INTERNAL_USER_ID_HEADER)
        const cfCountry = (request.cf as IncomingRequestCfProperties | undefined)?.country
        if (cfCountry) headers.set(COUNTRY_HEADER, cfCountry)

        const doStub = binding.get(binding.idFromName(threadId))
        const doRequest = new Request('https://chat-generate.internal/start', {
          method: 'POST',
          headers,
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