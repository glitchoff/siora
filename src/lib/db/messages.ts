/**
 * Message persistence.
 *
 * `parts` is stored as the AI SDK v5+ `UIMessage` part array, verbatim, so a
 * message round-trips through the DB without a lossy translation layer. The
 * client rehydrates the exact shape it streamed.
 *
 * Two properties matter here:
 *
 * - `msgid` is unique per thread, so saving is an idempotent upsert. A retried
 *   send, a resumed stream, or a double-submit can't duplicate history.
 * - Saves never throw. Losing a write must not break the chat the user is
 *   looking at, so failures are reported, not thrown.
 */
import { asc, desc, eq } from 'drizzle-orm'
import type { UIMessage } from 'ai'
import { getDb } from '#/db'
import { messages as messagesTable, messageFeedback } from '#/db/schema.ts'

/** A message as it comes back out, ready to hand to the client. */
export interface StoredMessage {
  /** Row primary key — `${threadId}:${msgid}`. */
  id: string
  /** The AI SDK message id, unique within the thread. This is the client's id. */
  msgid: string
  role: UIMessage['role']
  parts: unknown[]
  metadata: Record<string, unknown> | null
  createdAt: Date
}

/**
 * Reads a thread's history in stream order.
 *
 * `createdAt` alone isn't a stable sort (a whole turn can land inside one
 * millisecond), so rows sharing a timestamp keep their insertion order.
 * With `limit`, only the most recent N messages come back (chat context
 * window) — reversed into stream order.
 */
export async function listMessages(
  threadId: string,
  opts: { limit?: number } = {},
): Promise<StoredMessage[]> {
  const db = await getDb()
  if (opts.limit) {
    const recent = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.threadId, threadId))
      .orderBy(desc(messagesTable.createdAt), desc(messagesTable.msgid))
      .limit(opts.limit)
    return (recent as StoredMessage[]).reverse()
  }

  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.threadId, threadId))
    .orderBy(asc(messagesTable.createdAt), asc(messagesTable.msgid))

  return rows as StoredMessage[]
}

/**
 * Inserts messages, skipping any whose `msgid` already exists in the thread.
 *
 * Returns the rows that were actually written, so callers can tell a fresh
 * message from one that was already there.
 */
export async function saveMessages(
  threadId: string,
  messages: UIMessage[],
  opts: { metadata?: Record<string, unknown> | null } = {},
): Promise<{ saved: number; skipped: number }> {
  if (messages.length === 0) return { saved: 0, skipped: 0 }

  const db = await getDb()
  const rows = messages
    .filter(m => Boolean(m?.id))
    .map(m => ({
      // `id` is the table's primary key; `msgid` is the SDK's message id and is
      // what the per-thread unique constraint is built on.
      id: `${threadId}:${m.id}`,
      threadId,
      role: m.role,
      msgid: m.id,
      parts: (m.parts ?? []) as unknown[],
      metadata: (m as { metadata?: Record<string, unknown> | null }).metadata ?? opts.metadata ?? null,
    }))

  if (rows.length === 0) return { saved: 0, skipped: messages.length }

  const inserted = await db
    .insert(messagesTable)
    .values(rows)
    .onConflictDoNothing()
    .returning()

  return {
    saved: inserted.length,
    skipped: rows.length - inserted.length,
  }
}

/** Convenience for the common single-message case. */
export async function saveMessage(
  threadId: string,
  message: UIMessage,
): Promise<boolean> {
  const { saved } = await saveMessages(threadId, [message])
  return saved > 0
}

/** Removes a thread's history. The thread DELETE cascades, so this is for
 *  rewinding a conversation without dropping the thread itself. */
export async function deleteMessages(threadId: string): Promise<number> {
  const db = await getDb()
  const rows = await db
    .delete(messagesTable)
    .where(eq(messagesTable.threadId, threadId))
    .returning()
  return rows.length
}

/**
 * Best-effort save for use inside a stream. Never throws — a persistence
 * failure must not tear down a response the user is already reading.
 */
export async function saveMessagesQuietly(
  threadId: string | null | undefined,
  messages: UIMessage[],
  opts: { metadata?: Record<string, unknown> | null } = {},
): Promise<void> {
  if (!threadId || messages.length === 0) return
  try {
    await saveMessages(threadId, messages, opts)
  } catch (error) {
    console.error('[db/messages] save failed', { threadId, error })
  }
}

/** Records a user's report/feedback on a message. Throws on DB failure. */
export async function createMessageFeedback(input: {
  userId: string
  threadId: string
  messageId: string
  type: 'report' | 'feedback'
  message: string
}): Promise<void> {
  const db = await getDb()
  await db.insert(messageFeedback).values({
    id: crypto.randomUUID(),
    userId: input.userId,
    threadId: input.threadId,
    messageId: input.messageId,
    type: input.type,
    message: input.message,
  })
}
