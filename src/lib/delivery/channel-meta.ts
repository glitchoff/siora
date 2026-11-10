/**
 * Delivery channel metadata — client-safe.
 *
 * Split from `channels.ts` for the same reason `byok-catalog.ts` is split from
 * `byok.ts`: the settings UI needs the names and field labels, but must not
 * import the adapter implementations, which pull `node:crypto`, drizzle and
 * `#/db` into the browser bundle (see `.memory/guide.md`).
 *
 * Labels are written for the person filling the form, not for whoever reads the
 * code: they name what to paste, not what it is stored as.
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
  /** One line: where the result lands. */
  blurb: string
}

export const channelMeta: ChannelMeta[] = [
  {
    id: 'telegram',
    name: 'Telegram',
    helpUrl: 'https://core.telegram.org/bots#how-do-i-create-a-bot',
    blurb: 'Runs arrive as a message from your own bot',
    fields: [
      { key: 'botToken', label: 'From BotFather', placeholder: 'Paste what BotFather gave you', secret: true },
      { key: 'chatId', label: 'Your chat', placeholder: 'Paste your chat id', secret: false },
    ],
  },
  {
    id: 'slack',
    name: 'Slack',
    helpUrl: 'https://api.slack.com/messaging/webhooks',
    blurb: 'Runs arrive in the channel you pick',
    fields: [
      { key: 'url', label: 'Channel address', placeholder: 'Paste the incoming webhook URL', secret: true },
    ],
  },
  {
    id: 'webhook',
    name: 'Webhook',
    blurb: 'Runs are posted to your own endpoint',
    fields: [{ key: 'url', label: 'Address', placeholder: 'https://…', secret: false }],
  },
]
