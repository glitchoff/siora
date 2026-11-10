/**
 * /api/user/channels — delivery channels (Telegram, Slack, webhook).
 *
 * GET    → { connected: ChannelId[] }   never the credential
 * POST   { channel, ...fields }         verify with the provider, then store
 * POST   ?test=1 { channel }            send a test to an already-stored channel
 * DELETE ?channel=…                     remove it
 *
 * Everything is BYOK: the user supplies their own bot token or webhook URL. The
 * credential is write-only — it goes in, it never comes back.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/user/channels')({
  server: {
    handlers: {
      GET: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { listConnectedChannels } = await import('#/lib/delivery/channels.ts')
        return Response.json({ connected: await listConnectedChannels(userId) })
      },

      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: Record<string, unknown>
        try {
          body = (await request.json()) as Record<string, unknown>
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const channelId = typeof body.channel === 'string' ? body.channel : ''
        const { getChannel, saveChannel, readChannel } = await import('#/lib/delivery/channels.ts')
        const def = getChannel(channelId)
        if (!def) return Response.json({ error: 'Unknown channel' }, { status: 400 })

        const isTest = new URL(request.url).searchParams.get('test') === '1'

        // Test an already-saved channel: the credential is not in the body.
        if (isTest) {
          const cred = await readChannel(userId, def.id)
          if (!cred) return Response.json({ error: 'Channel is not connected' }, { status: 400 })
          const result = await def.test(cred)
          return result.ok
            ? Response.json({ success: true, message: result.message })
            : Response.json({ error: result.message }, { status: 400 })
        }

        // Connect: collect the declared fields, verify, then store.
        const cred: Record<string, string> = {}
        for (const field of def.fields) {
          const raw = body[field.key]
          const value = typeof raw === 'string' ? raw.trim() : ''
          if (!value) {
            return Response.json({ error: `${field.label} is required` }, { status: 400 })
          }
          cred[field.key] = value
        }

        const result = await def.test(cred)
        if (!result.ok) return Response.json({ error: result.message }, { status: 400 })

        await saveChannel(userId, def.id, cred)
        return Response.json({ success: true, channel: def.id })
      },

      DELETE: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const channelId = new URL(request.url).searchParams.get('channel')
        if (!channelId) return Response.json({ error: 'channel is required' }, { status: 400 })

        const { getChannel, removeChannel } = await import('#/lib/delivery/channels.ts')
        const def = getChannel(channelId)
        if (!def) return Response.json({ error: 'Unknown channel' }, { status: 400 })

        await removeChannel(userId, def.id)
        return Response.json({ success: true })
      },
    },
  },
})
