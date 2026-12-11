/**
 * POST /api/agent/run — machine-callable chat for AI agents/scripts.
 *
 * Auth: `Authorization: Bearer <AGENT_API_KEY>` (see lib/agent-auth.ts).
 * Runs as the agent test account. Body: { prompt, modeId?, modelSlug?,
 * threadId?, title? }. Starts generation in the thread's DO (same path as
 * /api/chat) and returns 202 { threadId } — poll GET /api/agent/run/:threadId
 * for the finished reply + presented files.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { verifyAgentRequest, agentUnauthorized, AGENT_USER_ID } from '#/lib/agent-auth.ts'
import { prepareChatRequest, INTERNAL_USER_ID_HEADER, INTERNAL_HOST } from '#/lib/chat/prepare-request.ts'
import { createThread, getThread } from '#/lib/db/threads.ts'

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ 'cloudflare:workers')
    return ((mod.env as unknown as Env).CHAT_GENERATION as DurableObjectNamespace) ?? null
  } catch {
    return null
  }
}

export const Route = createFileRoute('/api/agent/run')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        if (!(await verifyAgentRequest(request))) return agentUnauthorized()

        let input: {
          prompt?: unknown
          modeId?: unknown
          modelSlug?: unknown
          threadId?: unknown
          title?: unknown
        }
        try {
          input = (await request.json()) as typeof input
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
        if (!prompt) return Response.json({ error: 'prompt is required' }, { status: 400 })

        let threadId = typeof input.threadId === 'string' ? input.threadId : null
        let isNew = false
        if (threadId) {
          const existing = await getThread(AGENT_USER_ID, threadId)
          if (!existing) {
            return Response.json({ error: 'Thread not found for agent account' }, { status: 404 })
          }
        } else {
          threadId = crypto.randomUUID()
          await createThread(AGENT_USER_ID, {
            id: threadId,
            title: (typeof input.title === 'string' && input.title) || prompt.slice(0, 80),
            metadata: null,
          })
          isNew = true
        }

        const synthetic = new Request(`https://${INTERNAL_HOST}/api/chat`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [INTERNAL_USER_ID_HEADER]: AGENT_USER_ID,
          },
          body: JSON.stringify({
            message: { role: 'user', parts: [{ type: 'text', text: prompt }] },
            threadId,
            isNew,
            ...(typeof input.modeId === 'string' ? { modeId: input.modeId } : {}),
            ...(typeof input.modelSlug === 'string' ? { modelSlug: input.modelSlug } : {}),
          }),
        })

        const prepared = await prepareChatRequest(synthetic)
        if ('error' in prepared) return prepared.error

        const binding = await getChatGenerationBinding()
        if (!binding) {
          return Response.json({ error: 'Server misconfiguration' }, { status: 500 })
        }
        const doStub = binding.get(binding.idFromName(threadId))
        const doRequest = new Request(`https://${INTERNAL_HOST}/start`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [INTERNAL_USER_ID_HEADER]: AGENT_USER_ID,
          },
          body: JSON.stringify(prepared.body),
        })
        const startRes = await doStub.fetch(doRequest)
        if (!startRes.ok) {
          const err = await startRes.json().catch(() => ({ error: 'Generation failed to start' }))
          return Response.json(err, { status: startRes.status })
        }

        return Response.json(
          { ok: true, threadId, status: 'started', poll: `/api/agent/run/${threadId}` },
          { status: 202 },
        )
      },
    },
  },
})
