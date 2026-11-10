/**
 * POST /api/user/channels/telegram-chat — find the chat id for a bot token.
 *
 * Setting up a Telegram bot normally means hunting for your own numeric chat id,
 * which is a developer step in a form that should take two taps. Instead the
 * user pastes their bot token, messages the bot once, and presses Find: we read
 * the bot's own recent updates and hand back the chat.
 *
 * The token is used for this one call and is not stored — connecting is a
 * separate step, so an abandoned setup leaves nothing behind.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/user/channels/telegram-chat')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { botToken?: unknown }
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }
        const botToken = typeof body.botToken === 'string' ? body.botToken.trim() : ''
        if (!botToken) return Response.json({ error: 'Paste what BotFather gave you' }, { status: 400 })

        const { findTelegramChatId } = await import('#/lib/delivery/channels.ts')
        const found = await findTelegramChatId(botToken)
        if (!found.ok) return Response.json({ error: found.message }, { status: 400 })

        return Response.json({ chatId: found.chatId, name: found.name })
      },
    },
  },
})
