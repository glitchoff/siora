/**
 * Delivery channel metadata — client-safe.
 *
 * Split from `channels.ts` for the same reason `byok-catalog.ts` is split from
 * `byok.ts`: the settings UI needs the names and field labels, but must not
 * import the adapter implementations, which pull `node:crypto`, drizzle and
 * `#/db` into the browser bundle (see `.memory/guide.md`).
 */

export type ChannelId = 'webhook' | 'telegram' | 'slack'

export interface ChannelField {
  key: string
  label: string
  placeholder: string
  secret: boolean
}

export interface ChannelMeta {
  id: ChannelId
  name: string
  fields: ChannelField[]
  helpUrl?: string
}

export const channelMeta: ChannelMeta[] = [
  {
    id: 'telegram',
    name: 'Telegram',
    helpUrl: 'https://core.telegram.org/bots#how-do-i-create-a-bot',
    fields: [
      { key: 'botToken', label: 'Bot token', placeholder: '123456:ABC-DEF…', secret: true },
      { key: 'chatId', label: 'Chat id', placeholder: '123456789', secret: false },
    ],
  },
  {
    id: 'slack',
    name: 'Slack',
    helpUrl: 'https://api.slack.com/messaging/webhooks',
    fields: [
      {
        key: 'url',
        label: 'Incoming webhook URL',
        placeholder: 'https://hooks.slack.com/…',
        secret: true,
      },
    ],
  },
  {
    id: 'webhook',
    name: 'Webhook',
    fields: [{ key: 'url', label: 'URL', placeholder: 'https://…', secret: false }],
  },
]
