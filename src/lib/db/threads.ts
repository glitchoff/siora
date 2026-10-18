/**
 * Thread persistence.
 *
 * One place that knows how a user owns a thread. API routes stay thin:
 * identify the caller, delegate here, shape a response.
 *
 * Every function is scoped by `userId` — a thread is only ever reachable
 * through its owner.
 */
import { and, desc, eq, asc, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { threads as threadsTable } from '#/db/schema.ts'
import { messages as messagesTable } from '#/db/schema.ts'

export interface ThreadSummary {
  id: string
  title: string
  pinned: boolean
  metadata: Record<string, unknown> | null
  createdAt: Date
  updatedAt: Date
}

export const THREADS_PAGE_SIZE = 25

/**
 * Creates a thread, or returns the existing one untouched.
 *
 * Idempotent on purpose: the client mints the id and may retry, and a second
 * insert must never clobber the title a user has since renamed.
 */
export async function createThread(
  userId: string,
  input: { id: string; title?: string | null; metadata?: Record<string, unknown> | null },
): Promise<ThreadSummary> {
  const db = await getDb()
  const title = input.title?.trim() || 'New Chat'

  const [row] = await db
    .insert(threadsTable)
    .values({ id: input.id, userId, title, metadata: input.metadata ?? null })
    .onConflictDoNothing()
    .returning()

  if (row) return row as ThreadSummary

  const [existing] = await db
    .select()
    .from(threadsTable)
    .where(and(eq(threadsTable.id, input.id), eq(threadsTable.userId, userId)))
    .limit(1)

  if (!existing) throw new Error('Thread could not be created')
  return existing as ThreadSummary
}

/**
 * Ensures a thread row exists, without ever reading it back.
 *
 * `createThread` has to SELECT after a conflict to return the existing row,
 * which is an extra round-trip and a place to fail. When the caller only needs
 * the row to *exist* — the chat pipeline writing its first message, say — this
 * is enough: a plain insert that silently no-ops on conflict.
 */
export async function ensureThread(
  userId: string,
  input: { id: string; title?: string | null; metadata?: Record<string, unknown> | null },
): Promise<boolean> {
  const db = await getDb()
  const inserted = await db
    .insert(threadsTable)
    .values({
      id: input.id,
      userId,
      title: input.title?.trim() || 'New Chat',
      metadata: input.metadata ?? null,
    })
    .onConflictDoNothing()
    .returning()
  console.log('[db/ensureThread]', {
    id: input.id,
    userId,
    inserted: inserted.length > 0,
  })
  // Empty means "already there", which is success for our purposes.
  return inserted.length > 0
}

/**
 * Merges a patch into a thread's metadata (jsonb `||` — existing keys win over
 * nothing, the patch wins over existing). Used to keep `modeId` current on
 * threads that already exist: the metadata is only written at creation today,
 * so scheduled runs and mid-thread agent switches never updated it.
 */
export async function updateThreadMetadata(
  threadId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  if (Object.keys(patch).length === 0) return
  const db = await getDb()
  await db
    .update(threadsTable)
    .set({
      metadata: sql`coalesce(${threadsTable.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
    })
    .where(eq(threadsTable.id, threadId))
}

export async function listThreads(
  userId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ threads: ThreadSummary[]; hasMore: boolean }> {
  const db = await getDb()
  const limit = Math.max(1, Math.min(50, opts.limit ?? THREADS_PAGE_SIZE))
  const offset = Math.max(0, opts.offset ?? 0)

  // Fetch one extra row to answer `hasMore` without a count query.
  const rows = await db
    .select()
    .from(threadsTable)
    .where(eq(threadsTable.userId, userId))
    .orderBy(desc(threadsTable.pinned), desc(threadsTable.updatedAt))
    .limit(limit + 1)
    .offset(offset)

  return {
    threads: rows.slice(0, limit) as ThreadSummary[],
    hasMore: rows.length > limit,
  }
}

export async function getThread(userId: string, id: string): Promise<ThreadSummary | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(threadsTable)
    .where(and(eq(threadsTable.id, id), eq(threadsTable.userId, userId)))
    .limit(1)
  return (row as ThreadSummary) ?? null
}

export async function renameThread(
  userId: string,
  id: string,
  title: string,
): Promise<ThreadSummary | null> {
  const db = await getDb()
  const clean = title.trim()
  if (!clean) return null

  const [row] = await db
    .update(threadsTable)
    .set({ title: clean, updatedAt: new Date() })
    .where(and(eq(threadsTable.id, id), eq(threadsTable.userId, userId)))
    .returning()
  return (row as ThreadSummary) ?? null
}

export async function setThreadPinned(
  userId: string,
  id: string,
  pinned: boolean,
): Promise<ThreadSummary | null> {
  const db = await getDb()
  const [row] = await db
    .update(threadsTable)
    .set({ pinned })
    .where(and(eq(threadsTable.id, id), eq(threadsTable.userId, userId)))
    .returning()
  return (row as ThreadSummary) ?? null
}

export async function deleteThread(userId: string, id: string): Promise<boolean> {
  const db = await getDb()
  // Messages cascade via the foreign key.
  const rows = await db
    .delete(threadsTable)
    .where(and(eq(threadsTable.id, id), eq(threadsTable.userId, userId)))
    .returning()
  return rows.length > 0
}

/**
 * Branches a conversation: copies the parent thread's messages up to (and
 * including) `editMessageId` into a new thread owned by the same user, with a
 * `branchedFrom` marker on the new thread's metadata. When `editedText` is
 * given, the last (cloned) user message's text part is replaced with it.
 */
export async function branchThread(input: {
  userId: string
  parentThreadId: string
  editMessageId: string
  newThreadId: string
  title?: string
  editedText?: string
}): Promise<ThreadSummary | null> {
  const {
    userId,
    parentThreadId,
    editMessageId,
    newThreadId,
    title,
    editedText,
  } = input

  const db = await getDb()

  const parent = await getThread(userId, parentThreadId)
  if (!parent) return null

  const parentMessages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.threadId, parentThreadId))
    .orderBy(asc(messagesTable.createdAt), asc(messagesTable.msgid))

  const editIndex = parentMessages.findIndex((m) => m.msgid === editMessageId)
  if (editIndex === -1) return null

  const sliced = parentMessages.slice(0, editIndex + 1)

  // Apply the optional edit to the last (cloned) message's text part.
  if (editedText !== undefined && sliced.length > 0) {
    const lastMsg = sliced[sliced.length - 1] as {
      parts?: { type?: string; text?: string }[]
    }
    const parts = Array.isArray(lastMsg.parts) ? (lastMsg.parts as { type?: string; text?: string }[]) : []
    let textUpdated = false
    const updatedParts = parts.map((part) => {
      if (part && typeof part === 'object' && part.type === 'text') {
        textUpdated = true
        return { ...part, text: editedText }
      }
      return part
    })
    if (!textUpdated) updatedParts.unshift({ type: 'text', text: editedText })
    ;(lastMsg as { parts: unknown }).parts = updatedParts
  }

  const branchMsgId = crypto.randomUUID()

  const branchMeta = {
    branchedFrom: {
      threadId: parentThreadId,
      threadTitle: parent.title ?? 'Original Chat',
      messageId: editMessageId,
      clonedMessageId: branchMsgId,
    },
  }

  const newThread = await createThread(userId, {
    id: newThreadId,
    title: title ?? `Fork of ${parent.title ?? 'Chat'}`,
    metadata: parent.metadata
      ? { ...parent.metadata, ...branchMeta }
      : branchMeta,
  })

  // Re-point the cloned messages at the new thread. The branched-from marker
  // message gets a fresh id (clonedMessageId) so a branch point is navigable.
  const cloned = sliced.map((m) => {
    const isEditTarget = m.msgid === editMessageId
    const newMsgid = isEditTarget ? branchMsgId : crypto.randomUUID()
    return {
      id: `${newThreadId}:${newMsgid}`,
      threadId: newThreadId,
      msgid: newMsgid,
      role: m.role,
      parts: m.parts,
      metadata: m.metadata,
      createdAt: new Date(),
    }
  })

  if (cloned.length > 0) {
    await db.insert(messagesTable).values(cloned)
  }

  return newThread
}

/**
 * Bumps `updatedAt` so the thread sorts to the top of the sidebar. Called when
 * a message lands — a thread with new activity should outrank an idle one even
 * though its title never changed.
 */
export async function touchThread(id: string): Promise<void> {
  const db = await getDb()
  await db
    .update(threadsTable)
    .set({ updatedAt: new Date() })
    .where(eq(threadsTable.id, id))
}
