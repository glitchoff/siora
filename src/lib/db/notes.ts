/**
 * Notes persistence.
 *
 * Every function here is user-scoped: the caller passes `userId` and it is part
 * of the `where`, never trusted from a body. A note is private by default and
 * there is no "public" read path yet (sharing is TICKET-119).
 */
import { and, desc, eq, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { noteComments, notes } from '#/db/schema'
import {
  applyPatch,
  docForModel,
  newBlockId,
  NOTES_MAX_TABS,
  NOTES_WRITE_CAP_BYTES,
  outlineBlocks,
  parseDoc,
  payloadBytes,
  type NoteDoc,
  type PatchOp,
} from '#/lib/notes/blocks'

export interface NoteSummary {
  id: string
  title: string
  byline: string | null
  icon: string | null
  pinned: boolean
  updatedAt: Date
  createdAt: Date
  tabCount: number
  blockCount: number
}

export interface NoteDetail extends NoteSummary {
  doc: NoteDoc
  sourceThreadId: string | null
  revision: number
}

function counts(doc: NoteDoc) {
  let blockCount = 0
  for (const t of doc) blockCount += t.blocks.length
  return { tabCount: doc.length, blockCount }
}

/**
 * List a user's notes, optionally narrowed to one thread.
 *
 * `threadId` is the access boundary for the model: passed a thread, this
 * returns only that conversation's documents. Omitted, it lists the whole
 * library (for a human browsing, not for a turn).
 */
export async function listNotes(
  userId: string,
  opts: { limit?: number; threadId?: string | null } = {},
): Promise<NoteSummary[]> {
  const { limit = 60, threadId } = opts
  const db = await getDb()
  const where = threadId
    ? and(eq(notes.userId, userId), eq(notes.threadId, threadId))
    : eq(notes.userId, userId)
  const rows = await db
    .select({
      id: notes.id,
      title: notes.title,
      byline: notes.byline,
      icon: notes.icon,
      pinned: notes.pinned,
      updatedAt: notes.updatedAt,
      createdAt: notes.createdAt,
      doc: notes.doc,
    })
    .from(notes)
    .where(where)
    .orderBy(desc(notes.pinned), desc(notes.updatedAt))
    .limit(Math.min(limit, 100))

  return rows.map(({ doc, ...rest }) => {
    const parsed = parseDoc(doc)
    return { ...rest, ...counts(parsed) }
  })
}

export async function getNote(userId: string, id: string): Promise<NoteDetail | null> {
  const db = await getDb()
  const rows = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  const doc = parseDoc(row.doc)
  return {
    id: row.id,
    title: row.title,
    byline: row.byline,
    icon: row.icon,
    pinned: row.pinned,
    sourceThreadId: row.sourceThreadId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
    doc,
    ...counts(doc),
  }
}

/**
 * Create a note.
 *
 * `headings` writes the skeleton up front — the same "outline first" step the
 * model is told to take, so the human sees the plan before any prose exists.
 */
export async function createNote(
  userId: string,
  input: {
    title: string
    byline?: string | null
    headings?: string[]
    tabTitle?: string
    icon?: string | null
    /** The conversation this note belongs to. This is the access boundary. */
    threadId?: string | null
  },
): Promise<{ id: string; title: string }> {
  const db = await getDb()
  const tabId = newBlockId('tab')
  const doc: NoteDoc = [
    {
      id: tabId,
      title: input.tabTitle?.slice(0, 120) || 'Tab 1',
      depth: 0,
      blocks: outlineBlocks(input.headings ?? []),
    },
  ]
  const rows = await db
    .insert(notes)
    .values({
      userId,
      title: input.title.slice(0, 200) || 'Untitled',
      byline: input.byline?.slice(0, 400) ?? null,
      icon: input.icon?.slice(0, 8) ?? null,
      doc,
      threadId: input.threadId ?? null,
      sourceThreadId: input.threadId ?? null,
    })
    .returning()

  const created = rows[0]
  return created
}

/**
 * Find-and-replace editing, batched.
 *
 * The model's most natural edit primitive: no prior read, exact text, several
 * edits in one call. `applyStrReplace` enforces uniqueness so an ambiguous
 * match fails loudly instead of silently changing the wrong paragraph.
 */
export async function strReplaceNote(
  userId: string,
  id: string,
  replacements: { oldText: string; newText: string; all?: boolean }[],
): Promise<{ ok: boolean; changed: string[]; error?: string }> {
  const note = await getNote(userId, id)
  if (!note) return { ok: false, changed: [], error: 'note not found' }
  const { applyStrReplace } = await import('#/lib/notes/blocks')
  const result = applyStrReplace(note.doc, replacements)
  if (!result.ok) return { ok: false, changed: result.changed, error: result.error }
  const wrote = await writeDoc(userId, id, result.doc)
  if (!wrote) return { ok: false, changed: [], error: 'note not found' }
  return { ok: true, changed: result.changed }
}

/**
 * Write the document. Every mutation path goes through here, which is why there
 * is exactly one place a note is persisted.
 *
 * **Not mirrored to R2.** Claude's own docs are written "through the connector,
 * not as files" — the record is the document. A `.md` copy would be a second
 * source of truth that can drift from the one the editor renders, so the export
 * route derives markdown on demand instead.
 */
async function writeDoc(userId: string, id: string, doc: NoteDoc): Promise<boolean> {
  if (payloadBytes(doc) > NOTES_WRITE_CAP_BYTES * 4) {
    throw new Error('note is at its size limit — split it into another note')
  }
  const db = await getDb()
  const rows = await db
    .update(notes)
    .set({ doc, revision: sql`${notes.revision} + 1`, updatedAt: new Date() })
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .returning()
  return rows.length > 0
}

/** Targeted edit — the mechanism behind "change only what was asked". */
export async function patchNote(
  userId: string,
  id: string,
  ops: PatchOp[],
): Promise<{ ok: boolean; changed: string[]; error?: string; revision?: number }> {
  const note = await getNote(userId, id)
  if (!note) return { ok: false, changed: [], error: 'note not found' }
  const result = applyPatch(note.doc, ops)
  if (!result.ok) return { ok: false, changed: result.changed, error: result.error }
  const wrote = await writeDoc(userId, id, result.doc)
  if (!wrote) return { ok: false, changed: [], error: 'note not found' }
  return { ok: true, changed: result.changed }
}

/** Full-document write (the editor's autosave path). */
export async function saveNoteDoc(
  userId: string,
  id: string,
  doc: unknown,
  title?: string,
  byline?: string | null,
): Promise<boolean> {
  const parsed = parseDoc(doc).slice(0, NOTES_MAX_TABS)
  const db = await getDb()
  const rows = await db
    .update(notes)
    .set({
      doc: parsed,
      revision: sql`${notes.revision} + 1`,
      updatedAt: new Date(),
      ...(title != null ? { title: title.slice(0, 200) || 'Untitled' } : {}),
      ...(byline !== undefined ? { byline: byline?.slice(0, 400) ?? null } : {}),
    })
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .returning()
  return rows.length > 0
}

/** Rename / pin / icon — the library-level metadata. */
export async function updateNoteMeta(
  userId: string,
  id: string,
  patch: { title?: string; pinned?: boolean; icon?: string | null; byline?: string | null },
): Promise<boolean> {
  const db = await getDb()
  const rows = await db
    .update(notes)
    .set({
      ...(patch.title != null ? { title: patch.title.slice(0, 200) || 'Untitled' } : {}),
      ...(patch.pinned != null ? { pinned: patch.pinned } : {}),
      ...(patch.icon !== undefined ? { icon: patch.icon?.slice(0, 8) ?? null } : {}),
      ...(patch.byline !== undefined ? { byline: patch.byline?.slice(0, 400) ?? null } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .returning()
  return rows.length > 0
}

export async function deleteNote(userId: string, id: string): Promise<boolean> {
  const db = await getDb()
  const rows = await db
    .delete(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .returning()
  return rows.length > 0
}

/** Add or rename a tab. */
export async function addNoteTab(userId: string, id: string, title: string, depth = 0): Promise<string | null> {
  const note = await getNote(userId, id)
  if (!note) return null
  if (note.doc.length >= NOTES_MAX_TABS) return null
  const tabId = newBlockId('tab')
  const doc: NoteDoc = [
    ...note.doc,
    { id: tabId, title: title.slice(0, 120) || `Tab ${note.doc.length + 1}`, depth: depth === 1 ? 1 : 0, blocks: [] },
  ]
  await writeDoc(userId, id, doc)
  return tabId
}

export async function renameNoteTab(userId: string, id: string, tabId: string, title: string): Promise<boolean> {
  const note = await getNote(userId, id)
  if (!note) return false
  const doc = note.doc.map((t) => (t.id === tabId ? { ...t, title: title.slice(0, 120) || t.title } : t))
  return writeDoc(userId, id, doc)
}

// ---------------------------------------------------------------- comments

export interface NoteComment {
  id: string
  blockId: string | null
  anchorText: string | null
  author: string
  body: string
  sentToModel: boolean
  replyThreadId: string | null
  resolvedAt: Date | null
  createdAt: Date
}

export async function listComments(userId: string, noteId: string): Promise<NoteComment[]> {
  const db = await getDb()
  const owns = await getNote(userId, noteId)
  if (!owns) return []
  return db
    .select({
      id: noteComments.id,
      blockId: noteComments.blockId,
      anchorText: noteComments.anchorText,
      author: noteComments.author,
      body: noteComments.body,
      sentToModel: noteComments.sentToModel,
      replyThreadId: noteComments.replyThreadId,
      resolvedAt: noteComments.resolvedAt,
      createdAt: noteComments.createdAt,
    })
    .from(noteComments)
    .where(eq(noteComments.noteId, noteId))
    .orderBy(noteComments.createdAt)
}

export async function addComment(
  userId: string,
  noteId: string,
  input: { blockId?: string | null; anchorText?: string | null; body: string; author?: 'user' | 'assistant' },
): Promise<{ id: string } | null> {
  const owns = await getNote(userId, noteId)
  if (!owns) return null
  const db = await getDb()
  const rows = await db
    .insert(noteComments)
    .values({
      noteId,
      userId,
      blockId: input.blockId ?? null,
      anchorText: input.anchorText?.slice(0, 500) ?? null,
      body: input.body.slice(0, 4000),
      author: input.author ?? 'user',
      sentToModel: /@(siora|claude)/i.test(input.body),
    })
    .returning()
  return rows[0]
}

export async function resolveComment(userId: string, commentId: string): Promise<boolean> {
  const db = await getDb()
  const rows = await db
    .update(noteComments)
    .set({ resolvedAt: new Date() })
    .where(and(eq(noteComments.id, commentId), eq(noteComments.userId, userId)))
    .returning()
  return rows.length > 0
}

// ---------------------------------------------------------------- model view

/**
 * What the model reads. Ids + previews, never the whole payload.
 * `tabId` narrows to one tab so a long doc costs only the part being worked on.
 */
export async function readNoteForModel(userId: string, id: string, tabId?: string): Promise<string | null> {
  const note = await getNote(userId, id)
  if (!note) return null
  const doc = tabId ? note.doc.filter((t) => t.id === tabId) : note.doc
  return [
    `<note id="${note.id}" title="${note.title}" revision="${note.revision}">`,
    note.byline ? `byline: ${note.byline}` : '',
    docForModel(doc),
    '</note>',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Search inside one note's blocks. Returns a one-line match, or null. */
export async function searchNoteBody(userId: string, id: string, query: string): Promise<string | null> {
  const note = await getNote(userId, id)
  if (!note) return null
  const q = query.toLowerCase()
  for (const tab of note.doc) {
    for (const b of tab.blocks) {
      const text = JSON.stringify(b)
      const at = text.toLowerCase().indexOf(q)
      if (at === -1) continue
      const from = Math.max(0, at - 60)
      return `…${text.slice(from, from + 160).replace(/[{}"]/g, ' ').replace(/\s+/g, ' ').trim()}…`
    }
  }
  return null
}

/**
 * A compact index of the user's notes, for the chat context.
 *
 * The model needs to know what documents exist *before* it decides to search
 * for one — otherwise every "update my study guide" costs a `notes_list` round
 * trip, or worse, the model creates a second note with the same name. This is
 * bounded and truncated on purpose: it is an index, not the documents.
 *
 * Returns `null` when the user has no notes, so the prompt block is omitted
 * entirely rather than saying "you have no notes".
 */
export async function notesIndexForPrompt(
  userId: string,
  opts: { limit?: number; titleChars?: number } = {},
): Promise<string | null> {
  const limit = opts.limit ?? 15
  const titleChars = opts.titleChars ?? 60
  const rows = await listNotes(userId, { limit })
  if (rows.length === 0) return null
  return rows
    .map((n) => {
      const title = n.title.length > titleChars ? `${n.title.slice(0, titleChars - 1)}…` : n.title
      return `- ${n.id} — ${title} (${n.blockCount} blocks, updated ${n.updatedAt.toISOString().slice(0, 10)})`
    })
    .join('\n')
}


