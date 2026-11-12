/**
 * User-message persistence + context assembly.
 *
 * Given the prepared request, produces:
 * - fullMessages: previous DB history + the incoming user message
 * - saveDbPromise: background write of thread (if new) + user message
 * - titlePromise: parallel AI title generation for first messages
 *
 * The promises are intentionally NOT awaited here — generation starts while
 * they run; the stream callbacks await them before persisting assistant data.
 *
 * Ported from siora-chat `app/api/chat/persist-user-message.ts` — there are no
 * agents/files to describe. The anonymous branch is ported too: a guest's
 * transcript is client-only, so nothing is written.
 */
import { generateChatTitle } from '#/lib/ai/title.ts'
import { ensureThread, touchThread, updateThreadMetadata } from '#/lib/db/threads.ts'
import { saveMessagesQuietly } from '#/lib/db/messages.ts'
import type { ChatPart } from './format-messages.ts'

/** Human-readable summary of uploaded file parts (for title generation). */
function describeFileParts(parts: ChatPart[]): string {
  return parts
    .filter((p) => p.type === 'image' || p.type === 'file')
    .map((p: any) => {
      const name = p.filename ? ` "${p.filename}"` : ''
      const mime = p.mediaType || ''
      if (mime.startsWith('image/')) return `[Uploaded image${name}]`
      if (mime.includes('pdf')) return `[Uploaded PDF${name}]`
      if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('sheet'))
        return `[Uploaded spreadsheet${name}]`
      if (mime.includes('document') || mime.includes('word')) return `[Uploaded document${name}]`
      return `[Uploaded file${name}]`
    })
    .join(', ')
}

export type PersistedUserMessage = {
  fullMessages: Omit<UIMessage, 'id'>[]
  saveDbPromise: Promise<void> | null
  titlePromise: Promise<string | null>
  firstUserText: string
  isFirstPersistedMessage: boolean
}

type UIMessage = import('ai').UIMessage

/**
 * Builds conversation state and kicks off persistence side effects.
 */
export function prepareConversation(opts: {
  userId: string | null
  threadId: string | null
  isNew: boolean
  title?: string
  /** Active mode/agent id to persist to thread metadata on creation. */
  modeId?: string
  /** Model slug for this turn — stamped onto the user message metadata. */
  modelSlug?: string
  /**
   * The sources this thread runs with, frozen onto thread metadata when the row
   * is created. The composer's toggle is a new-chat control: whatever was on
   * when the thread started is what the thread has, so later turns cannot
   * change the tool set out from under a conversation that already used it.
   */
  sources?: string[]
  message: any
  clientMessages: any[] | undefined
  previousDbMessagesRaw: any[]
}): PersistedUserMessage {
  const {
    userId,
    threadId,
    isNew,
    title,
    modeId,
    modelSlug,
    sources,
    message,
    clientMessages,
    previousDbMessagesRaw,
  } = opts

  // ── Anonymous / guest ─────────────────────────────────────────────────────
  // No user means no owned thread row, so nothing may be written. The client
  // holds the transcript and resends it as `clientMessages` every turn, which
  // is also the only history a guest has.
  if (!userId) {
    const partsOf = (m: any): ChatPart[] =>
      m?.parts ?? (m?.content ? [{ type: 'text', text: m.content } as ChatPart] : [])

    const fullMessages: Omit<UIMessage, 'id'>[] =
      clientMessages && clientMessages.length > 0
        ? clientMessages.map(
            (m: any) => ({ role: m.role, parts: partsOf(m), content: '' }) as Omit<UIMessage, 'id'>,
          )
        : message
          ? [
              {
                role: message.role ?? 'user',
                parts: partsOf(message),
                content: '',
              } as Omit<UIMessage, 'id'>,
            ]
          : []

    return {
      fullMessages,
      saveDbPromise: null,
      titlePromise: Promise.resolve(null),
      firstUserText: '',
      isFirstPersistedMessage: false,
    }
  }

  // The incoming user turn — `message` is authoritative; the client list is
  // the fallback for callers that still send one.
  const userMsg =
    message ??
    [...(clientMessages ?? [])].reverse().find((m) => m?.role === 'user') ??
    null

  const userMsgId = userMsg?.id ?? crypto.randomUUID()
  const userParts: ChatPart[] =
    userMsg?.parts ?? (userMsg?.content ? [{ type: 'text', text: userMsg.content }] : [])

  const previousDbMessages: { role: 'user' | 'assistant'; parts: unknown[] }[] =
    previousDbMessagesRaw.map((m: any) => ({
      role: m.role as 'user' | 'assistant',
      parts: m.parts,
    }))

  const isFirstPersistedMessage = Boolean(threadId && previousDbMessages.length === 0)

  // Text of THIS turn's user message — feeds title generation. Attachments are
  // described too, so an upload-only first message still yields a title.
  let firstUserText = ''
  if (threadId) {
    const textParts = userParts
      .filter((p) => p.type === 'text')
      .map((p: any) => p.text ?? '')
      .join('\n')
    firstUserText = [textParts, describeFileParts(userParts)].filter(Boolean).join('\n')
  }

  // Title runs in parallel with the main stream so it's resolved by the time
  // we need to write it — the writer must still be open.
  const titlePromise =
    isFirstPersistedMessage && firstUserText && threadId
      ? generateChatTitle(firstUserText).catch(() => null)
      : Promise.resolve(null)

  let saveDbPromise: Promise<void> | null = null
  if (threadId) {
    // Per-message metadata: which agent and model produced this turn. Read by
    // the UI to render agent handoffs between messages.
    const messageMetadata: Record<string, unknown> | undefined =
      modeId || modelSlug
        ? { ...(modeId ? { modeId } : {}), ...(modelSlug ? { model: modelSlug } : {}) }
        : undefined

    saveDbPromise = (async () => {
      try {
        if (isNew) {
          console.log('[persist] creating thread row', { threadId, title: title ?? 'New Chat' })
          await ensureThread(userId, {
            id: threadId!,
            title: title ?? 'New Chat',
            // `sources` is frozen here, once, at creation — see the option's
            // doc comment. `modeId` keeps its existing behaviour (refreshed on
            // every turn below); sources deliberately do not.
            metadata: {
              ...(modeId ? { modeId } : {}),
              ...(sources && sources.length > 0 ? { sources } : {}),
            },
          })
          console.log('[persist] thread row created', { threadId })
          await touchThread(threadId!)
        } else if (modeId) {
          // Existing thread: keep metadata.modeId current so reopening the
          // thread (and scheduled runs into it) reflect the last agent used.
          await updateThreadMetadata(threadId!, { modeId })
        }
        console.log('[persist] saving user message', { threadId, userMsgId })
        await saveMessagesQuietly(
          threadId,
          [{ id: userMsgId, role: 'user', parts: userParts } as UIMessage],
          { metadata: messageMetadata },
        )
        console.log('[persist] user message saved', { threadId, userMsgId })
      } catch (err) {
        console.error('[chat] failed to save user message / thread in background:', err)
      }
    })()
  }

  const fullMessages: Omit<UIMessage, 'id'>[] = [
    ...previousDbMessages.map(
      (m) => ({ role: m.role, parts: m.parts, content: '' }) as Omit<UIMessage, 'id'>,
    ),
    { role: 'user', parts: userParts, content: '' } as Omit<UIMessage, 'id'>,
  ]

  return { fullMessages, saveDbPromise, titlePromise, firstUserText, isFirstPersistedMessage }
}
