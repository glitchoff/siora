/**
 * Delivery channels — where a finished agent run goes.
 *
 * A schedule that only writes into a thread helps someone who remembers to open
 * the app. Delivery makes the output find the user.
 *
 * **Everything is BYOK.** The user supplies their own bot token or webhook URL;
 * it is stored encrypted (see `lib/secrets/store.ts`) and Siora only relays. No
 * shared secrets, no per-message cost to Siora, and no abuse surface from
 * strangers messaging a bot Siora owns.
 *
 * The thread is ALWAYS written. Delivery is a notification on top, never a
 * replacement — otherwise there is no record to look back at.
 *
 * Telegram is the first adapter, not the product: Slack, WhatsApp and a generic
 * webhook share this interface.
 */
import { deleteSecret, listSecretKeys, putSecret, readSecret } from '#/lib/secrets/store.ts'
import { channelMeta, type ChannelField, type ChannelId } from './channel-meta.ts'
import { markdownToTelegramHtml } from './markdown.ts'

export type { ChannelId } from './channel-meta.ts'

/** Field list for a channel, from the client-safe metadata. */
const fieldsFor = (id: ChannelId) => channelMeta.find(c => c.id === id)?.fields ?? []

export interface ChannelMessage {
  /** Short heading, e.g. the agent or schedule name. */
  title: string
  /** The run's output, plain text. */
  body: string
  /** Optional link back into the app thread. */
  url?: string
}

export interface ChannelCredential {
  /** Generic webhook / Slack incoming webhook. */
  url?: string
  /** Telegram bot token from @BotFather. */
  botToken?: string
  /** Telegram chat to deliver to (the user's own chat id). */
  chatId?: string
}

export interface ChannelDef {
  id: ChannelId
  name: string
  /** What the user has to provide, for the settings form. */
  fields: ChannelField[]
  /** Where to get the credential. */
  helpUrl?: string
  /** Verify the credential before it is stored. */
  test(cred: ChannelCredential): Promise<{ ok: boolean; message: string }>
  /** Deliver one message. Throws on failure; the caller logs and continues. */
  send(cred: ChannelCredential, msg: ChannelMessage): Promise<void>
}

const SECRET_PREFIX = 'channel:'
const keyFor = (id: ChannelId) => SECRET_PREFIX + id

/** Plain-text body, used by the channels that do not render formatting. */
function plainText(msg: ChannelMessage): string {
  const parts = [msg.title, '', msg.body]
  if (msg.url) parts.push('', msg.url)
  return parts.join('\n')
}

/**
 * Telegram body: the title bolded, the agent's markdown converted, and a link
 * back into Siora.
 *
 * Telegram caps a message at 4096 characters and rejects the whole send if it
 * is longer, so the body is trimmed to fit rather than failing.
 */
function telegramHtml(msg: ChannelMessage): string {
  const link = msg.url ? `\n\n<a href="${msg.url}">Open in Siora</a>` : ''
  const head = `<b>${msg.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</b>`
  const body = markdownToTelegramHtml(msg.body)
  // 4096 total; leave room for the header and link.
  const budget = 4096 - head.length - link.length - 8
  const clipped = body.length > budget ? `${body.slice(0, budget)}…` : body
  return `${head}\n\n${clipped}${link}`
}

async function postJson(url: string, payload: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

/** Telegram Bot API call helper. */
async function telegram(botToken: string, method: string, body: unknown): Promise<Response> {
  return postJson(`https://api.telegram.org/bot${botToken}/${method}`, body)
}

async function telegramError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  if (res.status === 401 || res.status === 404) return 'Bot token rejected by Telegram'
  if (res.status === 400) return 'Telegram rejected the message — check the chat id'
  return `Telegram responded ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`
}

/**
 * Ask Telegram who has messaged this bot, and return the chat id.
 *
 * Finding your own chat id is the single worst step in setting up a Telegram
 * bot — it normally means messaging a helper bot or reading raw JSON. Instead
 * we read the bot's own recent updates: once the user has said anything to
 * their bot, their chat id is sitting right there.
 *
 * Returns the most recent private chat. Group chats are ignored: a run should
 * land where the user is, not in a channel they happen to administer.
 */
export async function findTelegramChatId(
  botToken: string,
): Promise<{ ok: true; chatId: string; name: string } | { ok: false; message: string }> {
  try {
    const res = await telegram(botToken, 'getUpdates', { limit: 100, allowed_updates: ['message'] })
    if (!res.ok) return { ok: false, message: await telegramError(res) }

    const data = (await res.json()) as {
      result?: {
        message?: {
          chat?: { id?: number; type?: string; first_name?: string; username?: string; title?: string }
        }
      }[]
    }
    const chats = (data.result ?? [])
      .map(u => u.message?.chat)
      .filter((c): c is NonNullable<typeof c> => !!c?.id && c.type === 'private')

    const latest = chats[chats.length - 1]
    if (!latest?.id) {
      return {
        ok: false,
        message: 'No message yet — send your bot any message in Telegram, then try again',
      }
    }
    const name = latest.first_name || latest.username || 'your chat'
    return { ok: true, chatId: String(latest.id), name }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Could not reach Telegram' }
  }
}

const webhook: ChannelDef = {
  id: 'webhook',
  name: 'Webhook',
  fields: fieldsFor('webhook'),
  async test(cred) {
    if (!cred.url) return { ok: false, message: 'A URL is required' }
    try {
      const res = await postJson(cred.url, { text: 'Siora delivery test' })
      return res.ok
        ? { ok: true, message: 'Delivered a test message' }
        : { ok: false, message: `Endpoint responded ${res.status}` }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not reach the URL' }
    }
  },
  async send(cred, msg) {
    if (!cred.url) throw new Error('No webhook URL configured')
    const res = await postJson(cred.url, { text: plainText(msg) })
    if (!res.ok) throw new Error(`Webhook responded ${res.status}`)
  },
}

const slack: ChannelDef = {
  id: 'slack',
  name: 'Slack',
  helpUrl: 'https://api.slack.com/messaging/webhooks',
  fields: fieldsFor('slack'),
  async test(cred) {
    if (!cred.url) return { ok: false, message: 'An incoming webhook URL is required' }
    try {
      const res = await postJson(cred.url, { text: 'Siora delivery test' })
      return res.ok
        ? { ok: true, message: 'Delivered a test message' }
        : { ok: false, message: `Slack responded ${res.status}` }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not reach Slack' }
    }
  },
  async send(cred, msg) {
    if (!cred.url) throw new Error('No Slack webhook configured')
    const res = await postJson(cred.url, { text: plainText(msg) })
    if (!res.ok) throw new Error(`Slack responded ${res.status}`)
  },
}

const telegramChannel: ChannelDef = {
  id: 'telegram',
  name: 'Telegram',
  helpUrl: 'https://core.telegram.org/bots#how-do-i-create-a-bot',
  fields: fieldsFor('telegram'),
  async test(cred) {
    if (!cred.botToken) return { ok: false, message: 'A bot token is required' }
    if (!cred.chatId) return { ok: false, message: 'A chat id is required' }
    try {
      // getMe proves the token; sendMessage proves the chat id and the pairing.
      const me = await telegram(cred.botToken, 'getMe', {})
      if (!me.ok) return { ok: false, message: await telegramError(me) }
      const sent = await telegram(cred.botToken, 'sendMessage', {
        chat_id: cred.chatId,
        text: 'Siora delivery test',
      })
      return sent.ok
        ? { ok: true, message: 'Delivered a test message' }
        : { ok: false, message: await telegramError(sent) }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not reach Telegram' }
    }
  },
  async send(cred, msg) {
    if (!cred.botToken || !cred.chatId) throw new Error('Telegram is not fully configured')

    const res = await telegram(cred.botToken, 'sendMessage', {
      chat_id: cred.chatId,
      text: telegramHtml(msg),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    })
    if (res.ok) return

    // A formatting bug must never lose the message. If Telegram rejected the
    // entities, resend as plain text — ugly beats silent.
    if (res.status === 400) {
      console.warn('[delivery] telegram rejected the HTML body, resending as plain text')
      const fallback = await telegram(cred.botToken, 'sendMessage', {
        chat_id: cred.chatId,
        text: plainText(msg).slice(0, 4096),
        link_preview_options: { is_disabled: true },
      })
      if (fallback.ok) return
      throw new Error(await telegramError(fallback))
    }
    throw new Error(await telegramError(res))
  },
}

export const channels: ChannelDef[] = [telegramChannel, slack, webhook]

export function getChannel(id: string): ChannelDef | undefined {
  return channels.find(c => c.id === id)
}

// ── Per-user storage ────────────────────────────────────────────────────────

/** Which channels this user has connected. Never returns a credential. */
export async function listConnectedChannels(userId: string): Promise<ChannelId[]> {
  const keys = await listSecretKeys(userId)
  return keys
    .filter(k => k.startsWith(SECRET_PREFIX))
    .map(k => k.slice(SECRET_PREFIX.length) as ChannelId)
    .filter(id => channels.some(c => c.id === id))
}

export async function saveChannel(
  userId: string,
  id: ChannelId,
  cred: ChannelCredential,
): Promise<void> {
  await putSecret(userId, keyFor(id), cred)
}

export async function readChannel(
  userId: string,
  id: ChannelId,
): Promise<ChannelCredential | null> {
  return readSecret<ChannelCredential>(userId, keyFor(id))
}

export async function removeChannel(userId: string, id: ChannelId): Promise<void> {
  await deleteSecret(userId, keyFor(id))
}

/**
 * Deliver one message to several channels.
 *
 * Best-effort by design: a revoked token or a dead endpoint must never make a
 * run look failed, because the thread write already succeeded and is the source
 * of truth. Failures are logged and reported, not thrown.
 */
export async function deliver(
  userId: string,
  channelIds: string[],
  msg: ChannelMessage,
): Promise<{ channel: string; ok: boolean; error?: string }[]> {
  const results: { channel: string; ok: boolean; error?: string }[] = []
  for (const id of channelIds) {
    const def = getChannel(id)
    if (!def) {
      results.push({ channel: id, ok: false, error: 'Unknown channel' })
      continue
    }
    try {
      const cred = await readChannel(userId, def.id)
      if (!cred) {
        results.push({ channel: id, ok: false, error: 'Not connected' })
        continue
      }
      await def.send(cred, msg)
      results.push({ channel: id, ok: true })
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Delivery failed'
      console.error(`[delivery] ${id} failed:`, error)
      results.push({ channel: id, ok: false, error })
    }
  }
  return results
}
