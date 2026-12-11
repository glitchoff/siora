/**
 * Thread persistence.
 *
 * One place that knows how a user owns a thread. API routes stay thin:
 * identify the caller, delegate here, shape a response.
 *
 * Every function is scoped by `userId` â€” a thread is only ever reachable
 * through its owner.
 */
import { and, desc, eq, asc, inArray, isNull, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { threads as threadsTable } from '#/db/schema.ts'
import { messages as messagesTable } from '#/db/schema.ts'
import { sharedThreads, sharedThreadVersions } from '#/db/schema.ts'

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
 * the row to *exist* â€” the chat pipeline writing its first message, say â€” this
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
 * Merges a patch into a thread's metadata (jsonb `||` â€” existing keys win over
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
 * a message lands â€” a thread with new activity should outrank an idle one even
 * though its title never changed.
 */
export async function touchThread(id: string): Promise<void> {
  const db = await getDb()
  await db
    .update(threadsTable)
    .set({ updatedAt: new Date() })
    .where(eq(threadsTable.id, id))
}
// ---------------------------------------------------------------- publishing
//
// A published chat is a SNAPSHOT, not a pointer at the live thread. The public
// page must not change when the original is continued, renamed or deleted â€” a
// link that has been handed out has to keep meaning what it meant.
//
// Publishing also VERSIONS. Republishing appends rather than overwrites, so a
// link shared for v1 keeps serving v1 even after v2 exists. The publication row
// (`sharedThreads`) owns the slug; the frozen messages live in
// `sharedThreadVersions`, one row per publish.

export interface SharedFile {
  url: string
  filename: string
  sizeBytes?: number
}

/**
 * Files presented via `sandbox_present_files` in a message's parts. These are
 * the durable artifacts (the uploaded file + public URL) — without carrying
 * them into the snapshot, a published page can only link to a file it never
 * mentions, and the in-page preview never appears.
 */
export function filesOf(parts: unknown): SharedFile[] {
  if (!Array.isArray(parts)) return []
  const out: SharedFile[] = []
  for (const p of parts) {
    if (typeof p !== 'object' || p === null) continue
    const part = p as Record<string, unknown>
    const type = typeof part.type === 'string' ? part.type : ''
    const toolName =
      (typeof part.toolName === 'string' ? part.toolName : undefined) ??
      (typeof part.tool_name === 'string' ? part.tool_name : undefined)
    const isPresent =
      type === 'tool-sandbox_present_files' ||
      toolName === 'sandbox_present_files' ||
      type === 'sandbox_present_files'
    if (!isPresent) continue
    const output = part.output as Record<string, unknown> | undefined
    const url = typeof output?.url === 'string' ? output.url : undefined
    const filename =
      (typeof output?.filename === 'string' ? output.filename : undefined) ??
      (typeof (part.input as Record<string, unknown> | undefined)?.path === 'string'
        ? ((part.input as Record<string, unknown>).path as string).split('/').pop()
        : undefined)
    if (!url || !filename) continue
    const sizeBytes =
      typeof output?.sizeBytes === 'number' ? output.sizeBytes : undefined
    out.push({ url, filename, ...(sizeBytes != null ? { sizeBytes } : {}) })
  }
  return out
}

/** Plain text out of an AI SDK `parts` array. Tool parts are not published. */
export function textOf(parts: unknown): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .filter(
      (p): p is { type: string; text: string } =>
        typeof p === 'object' &&
        p !== null &&
        (p as { type?: unknown }).type === 'text' &&
        typeof (p as { text?: unknown }).text === 'string',
    )
    .map((p) => p.text)
    .join('\n\n')
    .trim()
}

/**
 * Public URL segment. Deliberately not the thread id: `id` is the handle the
 * private API authenticates against, and a published URL must never double as
 * one. 12 chars of base36 is ~62 bits â€” unguessable, short enough to read out.
 */
function newShareSlug(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  return n.toString(36).padStart(12, '0').slice(-12)
}

export interface SharedMessage {
  id: string
  role: string
  text: string
  /** Artifacts presented in this message (sandbox_present_files outputs). */
  files?: SharedFile[]
}

export interface SharedVersion {
  version: number
  createdAt: Date
  messageCount: number
}

export interface SharedThread {
  slug: string
  title: string
  messages: SharedMessage[]
  indexable: boolean
  publishedAt: Date
  /** Which version is being served. */
  version: number
  /** Every live version, newest first. Drives the version picker. */
  versions: SharedVersion[]
}

/**
 * Publishes a thread â€” or appends a new version of an existing publication â€”
 * copying messages up to and including `uptoMessageId`.
 *
 * `uptoMessageId` bounds the snapshot: a user shares the answer they mean, and
 * everything after it stays private, including messages sent later.
 *
 * Republishing keeps the slug (the link already handed out keeps working) and
 * increments the version. The previous snapshot is left untouched.
 */
export async function publishThread(
  userId: string,
  threadId: string,
  uptoMessageId?: string,
): Promise<{ slug: string; version: number; publishedAt: Date; unchanged: boolean } | null> {
  const db = await getDb()

  const thread = await getThread(userId, threadId)
  if (!thread) return null

  const rows = await db
    .select({
      msgid: messagesTable.msgid,
      role: messagesTable.role,
      parts: messagesTable.parts,
    })
    .from(messagesTable)
    .where(eq(messagesTable.threadId, threadId))
    .orderBy(asc(messagesTable.createdAt), asc(messagesTable.msgid))

  if (rows.length === 0) return null

  let bounded = rows
  if (uptoMessageId) {
    const idx = rows.findIndex((m) => m.msgid === uptoMessageId)
    if (idx === -1) return null
    bounded = rows.slice(0, idx + 1)
  }

  const messages = bounded
    .map((m) => {
      const files = m.role === 'user' ? [] : filesOf(m.parts)
      return {
        id: m.msgid,
        role: m.role === 'user' ? 'user' : 'assistant',
        text: textOf(m.parts),
        ...(files.length > 0 ? { files } : {}),
      }
    })
    .filter((m) => m.text.length > 0 || m.files)

  if (messages.length === 0) return null

  const lastId = bounded[bounded.length - 1]?.msgid ?? null
  const title = thread.title ?? 'Untitled'

  // The publication for this thread, if one exists.
  const [existing] = await db
    .select({ slug: sharedThreads.slug, currentVersion: sharedThreads.currentVersion })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .limit(1)

  if (existing) {
    // Refuse a republish that would be identical to the newest live version.
    // The version list is what a reader navigates, so two indistinguishable
    // versions are noise, not history.
    const [latest] = await db
      .select({ messages: sharedThreadVersions.messages, uptoMessageId: sharedThreadVersions.uptoMessageId, title: sharedThreadVersions.title })
      .from(sharedThreadVersions)
      .where(
        and(
          eq(sharedThreadVersions.shareSlug, existing.slug),
          isNull(sharedThreadVersions.retractedAt),
        ),
      )
      .orderBy(desc(sharedThreadVersions.version))
      .limit(1)

    if (
      latest &&
      latest.uptoMessageId === lastId &&
      latest.title === title &&
      JSON.stringify(latest.messages) === JSON.stringify(messages)
    ) {
      return {
        slug: existing.slug,
        version: existing.currentVersion,
        publishedAt: new Date(),
        unchanged: true,
      }
    }

    const nextVersion = existing.currentVersion + 1
    await db.insert(sharedThreadVersions).values({
      shareSlug: existing.slug,
      version: nextVersion,
      title,
      uptoMessageId: lastId,
      messages,
    })
    await db
      .update(sharedThreads)
      .set({ currentVersion: nextVersion, retractedAt: null, title })
      .where(eq(sharedThreads.slug, existing.slug))
    return { slug: existing.slug, version: nextVersion, publishedAt: new Date(), unchanged: false }
  }

  // New publication. Retry on the (vanishingly unlikely) slug collision rather
  // than check-then-write, which would be a race.
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = newShareSlug()
    const inserted = await db
      .insert(sharedThreads)
      .values({ slug, userId, sourceThreadId: threadId, title, currentVersion: 1 })
      .onConflictDoNothing({ target: sharedThreads.slug })
      .returning()

    if (inserted.length > 0) {
      await db.insert(sharedThreadVersions).values({
        shareSlug: slug,
        version: 1,
        title,
        uptoMessageId: lastId,
        messages,
      })
      return { slug, version: 1, publishedAt: new Date(), unchanged: false }
    }
  }
  throw new Error('Could not allocate a share slug')
}

/**
 * Retracts a publication â€” or one version of it.
 *
 * Retracting the whole thing sets `sharedThreads.retractedAt`, which makes the
 * slug unavailable. Retracting a single version leaves the slug live and just
 * withdraws that snapshot, so the newest remaining version is served instead.
 */
export async function unpublishThread(
  userId: string,
  threadId: string,
  version?: number,
): Promise<boolean> {
  const db = await getDb()

  const [pub] = await db
    .select({ slug: sharedThreads.slug })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .limit(1)
  if (!pub) return false

  if (version === undefined) {
    await db
      .update(sharedThreads)
      .set({ retractedAt: new Date() })
      .where(eq(sharedThreads.slug, pub.slug))
    return true
  }

  const rows = await db
    .update(sharedThreadVersions)
    .set({ retractedAt: new Date() })
    .where(
      and(eq(sharedThreadVersions.shareSlug, pub.slug), eq(sharedThreadVersions.version, version)),
    )
    .returning()
  return rows.length > 0
}

/** The live publication for a thread, if any. Owner-scoped. */
export async function getThreadShare(
  userId: string,
  threadId: string,
): Promise<{ slug: string; publishedAt: Date; version: number } | null> {
  const db = await getDb()
  const [row] = await db
    .select({
      slug: sharedThreads.slug,
      createdAt: sharedThreads.createdAt,
      retractedAt: sharedThreads.retractedAt,
      currentVersion: sharedThreads.currentVersion,
    })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .limit(1)
  if (!row || row.retractedAt) return null
  return {
    slug: row.slug,
    publishedAt: new Date(row.createdAt),
    version: row.currentVersion,
  }
}

export interface OwnedShareVersion {
  version: number
  createdAt: Date
  retractedAt: Date | null
  messageCount: number
  title: string
}

/**
 * Every version of a thread's publication, newest first, including retracted
 * ones. The publish studio is the only caller: it is the owner's history, so
 * it shows versions that visitors can no longer reach.
 */
export async function getOwnedShareVersions(
  userId: string,
  threadId: string,
): Promise<{
  slug: string
  currentVersion: number
  versions: OwnedShareVersion[]
} | null> {
  const db = await getDb()
  const [pub] = await db
    .select({ slug: sharedThreads.slug, currentVersion: sharedThreads.currentVersion })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .limit(1)
  if (!pub) return null

  const rows = await db
    .select({
      version: sharedThreadVersions.version,
      createdAt: sharedThreadVersions.createdAt,
      retractedAt: sharedThreadVersions.retractedAt,
      title: sharedThreadVersions.title,
      messages: sharedThreadVersions.messages,
    })
    .from(sharedThreadVersions)
    .where(eq(sharedThreadVersions.shareSlug, pub.slug))
    .orderBy(desc(sharedThreadVersions.version))

  return {
    slug: pub.slug,
    currentVersion: pub.currentVersion,
    versions: rows.map((r) => ({
      version: r.version,
      createdAt: new Date(r.createdAt),
      retractedAt: r.retractedAt ? new Date(r.retractedAt) : null,
      messageCount: Array.isArray(r.messages) ? r.messages.length : 0,
      title: r.title,
    })),
  }
}

/**
 * Un-retracts one version of a thread's publication. The publication itself
 * must still be live — restoring a version of a retracted publication would
 * make a slug work that the owner took down.
 */
export async function restoreThreadVersion(
  userId: string,
  threadId: string,
  version: number,
): Promise<boolean> {
  const db = await getDb()
  const [pub] = await db
    .select({ slug: sharedThreads.slug, retractedAt: sharedThreads.retractedAt })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .limit(1)
  if (!pub || pub.retractedAt) return false

  const restored = await db
    .update(sharedThreadVersions)
    .set({ retractedAt: null })
    .where(and(eq(sharedThreadVersions.shareSlug, pub.slug), eq(sharedThreadVersions.version, version)))
    .returning()
  return restored.length > 0
}

/** Sets whether crawlers may index the shared page. Owner-scoped. */
export async function setShareIndexable(
  userId: string,
  threadId: string,
  indexable: boolean,
): Promise<boolean> {
  const db = await getDb()
  const rows = await db
    .update(sharedThreads)
    .set({ indexable })
    .where(and(eq(sharedThreads.userId, userId), eq(sharedThreads.sourceThreadId, threadId)))
    .returning()
  return rows.length > 0
}

/**
 * Reads a shared chat for the public page.
 *
 * No `userId` on purpose â€” this is the one read that is not owner-scoped.
 * `retractedAt IS NULL` on both tables is the gate, evaluated per request, so
 * Retract takes effect immediately.
 *
 * `version` selects a specific snapshot. Omitted, the newest live version is
 * served â€” which is what makes an old link keep working after a republish.
 */
export async function getSharedThread(
  slug: string,
  version?: number,
): Promise<SharedThread | null> {
  const db = await getDb()

  const [pub] = await db
    .select({
      slug: sharedThreads.slug,
      indexable: sharedThreads.indexable,
      createdAt: sharedThreads.createdAt,
    })
    .from(sharedThreads)
    .where(and(eq(sharedThreads.slug, slug), isNull(sharedThreads.retractedAt)))
    .limit(1)
  if (!pub) return null

  const liveVersions = await db
    .select({
      version: sharedThreadVersions.version,
      createdAt: sharedThreadVersions.createdAt,
      messages: sharedThreadVersions.messages,
    })
    .from(sharedThreadVersions)
    .where(
      and(eq(sharedThreadVersions.shareSlug, slug), isNull(sharedThreadVersions.retractedAt)),
    )
    .orderBy(desc(sharedThreadVersions.version))

  if (liveVersions.length === 0) return null

  const selected = version
    ? liveVersions.find((v) => v.version === version)
    : liveVersions[0]
  if (!selected) return null

  const messages = Array.isArray(selected.messages) ? selected.messages : []
  const title = messages.length > 0 ? await titleFor(slug, selected.version) : 'Untitled'

  return {
    slug: pub.slug,
    title,
    messages,
    indexable: pub.indexable !== false,
    publishedAt: selected.createdAt ? new Date(selected.createdAt) : new Date(),
    version: selected.version,
    versions: liveVersions.map((v) => ({
      version: v.version,
      createdAt: v.createdAt ? new Date(v.createdAt) : new Date(),
      messageCount: Array.isArray(v.messages) ? v.messages.length : 0,
    })),
  }
}

export interface PublicPublication {
  slug: string
  title: string
  snippet: string
  promptCount: number
  replyCount: number
  hasArtifacts: boolean
  publishedAt: string
}

/**
 * Every live, indexable publication, newest first — the directory page's
 * data. Non-owner-scoped like `getSharedThread`, and gated on `indexable`:
 * opting a chat out of search also opts it out of the directory.
 * Newest live version per slug wins, matching the page the link serves.
 */
export async function listPublications(limit = 200): Promise<PublicPublication[]> {
  const db = await getDb()
  const pubs = await db
    .select({ slug: sharedThreads.slug })
    .from(sharedThreads)
    .where(
      and(
        isNull(sharedThreads.retractedAt),
        eq(sharedThreads.indexable, true),
      ),
    )
  if (pubs.length === 0) return []
  const slugs = pubs.map((p) => p.slug)

  const versions = await db
    .select({
      shareSlug: sharedThreadVersions.shareSlug,
      version: sharedThreadVersions.version,
      title: sharedThreadVersions.title,
      messages: sharedThreadVersions.messages,
      createdAt: sharedThreadVersions.createdAt,
    })
    .from(sharedThreadVersions)
    .where(
      and(
        inArray(sharedThreadVersions.shareSlug, slugs),
        isNull(sharedThreadVersions.retractedAt),
      ),
    )
    .orderBy(desc(sharedThreadVersions.version))

  const newest = new Map<string, (typeof versions)[number]>()
  for (const v of versions) {
    if (!newest.has(v.shareSlug)) newest.set(v.shareSlug, v)
  }

  return [...newest.values()]
    .sort(
      (a, b) =>
        new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
    )
    .slice(0, limit)
    .map((v) => {
      const messages = Array.isArray(v.messages) ? v.messages : []
      const firstUser = messages.find((m) => m.role === 'user')
      const promptCount = messages.filter((m) => m.role === 'user').length
      return {
        slug: v.shareSlug,
        title: v.title || 'Untitled',
        snippet: (firstUser?.text ?? '').replace(/\s+/g, ' ').slice(0, 180),
        promptCount,
        replyCount: messages.length - promptCount,
        hasArtifacts: messages.some((m) => m.files?.length),
        publishedAt: v.createdAt ? new Date(v.createdAt).toISOString() : new Date().toISOString(),
      }
    })
}

/** The title stored with one version, falling back to the publication's. */
async function titleFor(slug: string, version: number): Promise<string> {
  const db = await getDb()
  const [row] = await db
    .select({ title: sharedThreadVersions.title })
    .from(sharedThreadVersions)
    .where(and(eq(sharedThreadVersions.shareSlug, slug), eq(sharedThreadVersions.version, version)))
    .limit(1)
  return row?.title ?? 'Untitled'
}

/**
 * Forks a shared chat into the caller's own threads.
 *
 * Copies from the frozen snapshot, never the live source thread â€” the caller
 * may not own it, and it may have drifted since publishing.
 *
 * Options, all applied to the copy rather than the source:
 * - `version` forks a specific published version instead of the newest.
 * - `uptoMessageId` stops the copy at that message.
 * - `promptsOnly` keeps just the user's questions, dropping the replies.
 * - `title` overrides the default "â€¦ (fork)" name.
 */
export async function forkSharedThread(input: {
  userId: string
  slug: string
  newThreadId: string
  version?: number
  title?: string
  uptoMessageId?: string
  promptsOnly?: boolean
}): Promise<ThreadSummary | null> {
  const { userId, slug, newThreadId, version, title, uptoMessageId, promptsOnly } = input
  const source = await getSharedThread(slug, version)
  if (!source) return null

  let messages = source.messages
  if (uptoMessageId) {
    const idx = messages.findIndex((m) => m.id === uptoMessageId)
    if (idx === -1) return null
    messages = messages.slice(0, idx + 1)
  }
  if (promptsOnly) messages = messages.filter((m) => m.role === 'user')
  if (messages.length === 0) return null

  const db = await getDb()
  const thread = await createThread(userId, {
    id: newThreadId,
    title: (title?.trim() || `${source.title} (fork)`).slice(0, 50),
    metadata: {
      forkedFrom: {
        shareSlug: source.slug,
        threadTitle: source.title,
        version: source.version,
        ...(uptoMessageId ? { uptoMessageId } : {}),
        ...(promptsOnly ? { promptsOnly: true } : {}),
      },
    },
  })

  await db.insert(messagesTable).values(
    messages.map((m) => ({
      id: `${newThreadId}:${crypto.randomUUID()}`,
      threadId: newThreadId,
      msgid: crypto.randomUUID(),
      role: m.role,
      parts: [{ type: 'text', text: m.text }],
      metadata: null,
      createdAt: new Date(),
    })),
  )

  return thread
}


