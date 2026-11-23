import { tool } from 'ai'
import { z } from 'zod'
import {
  addComment,
  addNoteTab,
  createNote,
  getNote,
  listComments,
  listNotes,
  patchNote,
  readNoteForModel,
  renameNoteTab,
  saveNoteDoc,
  searchNoteBody,
  strReplaceNote,
} from '#/lib/db/notes'
import { findBlock, NOTES_WRITE_CAP_BYTES, outlineBlocks, parseDoc, payloadBytes } from '#/lib/notes/blocks'

const ctxSchema = z.object({
  userId: z.string().nullable().optional(),
  /**
   * The conversation this turn is in. Notes are scoped to it: the model sees
   * only the documents created in this chat, so one conversation never leaks
   * into another's context.
   */
  threadId: z.string().nullable().optional(),
})

function getThreadId(ctx: unknown): string | null {
  return (ctx as { threadId?: string | null } | undefined)?.threadId ?? null
}
type ExecuteOptions = { context?: unknown }

function getUserId(ctx: unknown): string {
  const userId = (ctx as { userId?: string | null } | undefined)?.userId
  if (!userId) throw new Error('Notes tools require an authenticated user.')
  return userId
}

/**
 * The block schema, shared by every tool that accepts content.
 *
 * Deliberately loose (`z.record`) rather than a discriminated union: the model
 * gets one description of the shape in prose, and `parseBlock` coerces it. A
 * strict union produces a schema so large it costs more context than the doc.
 */
const blockInput = z
  .record(z.string(), z.unknown())
  .describe(
    'A block: { type, ...payload }. Types: heading{level 1-4,text}, text{text}, list{ordered,items[]}, ' +
      'tasks{items[{text,done}]}, table{header[],rows[[{text,chip?}]],columns?}, chart{kind:bar|line|area|donut,title,data[{label,value}]}, ' +
      'diagram{kind:flow|architecture|quadrant|funnel|timeline|tree|roadmap,nodes[{id,label,detail?}],edges[{from,to,label?}]}, ' +
      'latex{source,caption?}, csv{source}, image{url,alt?,caption?}, callout{tone:note|warning|success|danger,title?,text}, ' +
      'quote{text,attribution?}, divider{}.',
  )

const patchOpInput = z
  .record(z.string(), z.unknown())
  .describe(
    'One patch op: {op:"replace",blockId,block} | {op:"insert",tabId?,index?,blocks[]} | ' +
      '{op:"delete",blockId} | {op:"move",blockId,toIndex}.',
  )

function capGuard(blocks: unknown[]): void {
  if (payloadBytes(blocks) > NOTES_WRITE_CAP_BYTES) {
    throw new Error(
      `This write is ${Math.round(payloadBytes(blocks) / 1024)} KB, over the ${NOTES_WRITE_CAP_BYTES / 1024} KB per-call cap. ` +
        'Split it into several calls (write the outline, then fill one section at a time).',
    )
  }
}

export const notesCreateTool = tool({
  description:
    'Create a new document in the user\'s Notes library. Use for anything document-shaped that the user will keep, share or send: ' +
    'a memo, plan, report, resume, spec, guide, SOP, study guide, essay. NOT for quick answers or comparisons — those stay in chat. ' +
    'Pass `headings` to lay out the section skeleton immediately so the doc appears as a plan the user can see, then fill it with notes_append.',
  inputSchema: z.object({
    title: z.string().describe('The document title.'),
    byline: z.string().optional().describe('One line under the title, e.g. "Prepared for Abhay — covers sections 24.1–24.6".'),
    headings: z.array(z.string()).optional().describe('Section headings for the first tab, in order. This is the outline.'),
    tabTitle: z.string().optional().describe('Title of the first tab. Defaults to "Tab 1".'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ title, byline, headings, tabTitle }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const threadId = getThreadId(context)
    const note = await createNote(userId, { title, byline, headings, tabTitle, threadId })
    return {
      ok: true,
      noteId: note.id,
      title: note.title,
      note: 'The note is open in the side pane. Now fill it section by section with notes_append.',
    }
  },
})

export const notesOutlineTool = tool({
  description:
    'Add heading placeholders to a tab so the document fills in visibly. Use this first when a doc will be long, then ' +
    'replace each placeholder heading with real content via notes_append.',
  inputSchema: z.object({
    noteId: z.string(),
    tabId: z.string().optional(),
    headings: z.array(z.string()).describe('Section headings, in order.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, tabId, headings }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const blocks = outlineBlocks(headings)
    capGuard(blocks)
    const r = await patchNote(userId, noteId, [{ op: 'insert', tabId, blocks }])
    if (!r.ok) return { ok: false, error: r.error }
    return { ok: true, changed: r.changed }
  },
})

export const notesAppendTool = tool({
  description:
    'Append blocks to the end of a tab. This is the main way a document gets written: call it once per section. ' +
    `Each call is capped at ${NOTES_WRITE_CAP_BYTES / 1024} KB — chunk long sections.`,
  inputSchema: z.object({
    noteId: z.string(),
    tabId: z.string().optional().describe('Which tab. Defaults to the first.'),
    blocks: z.array(blockInput).describe('Blocks to append, in order.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, tabId, blocks }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    capGuard(blocks)
    const r = await patchNote(userId, noteId, [{ op: 'insert', tabId, blocks }])
    if (!r.ok) return { ok: false, error: r.error }
    return { ok: true, changed: r.changed }
  },
})

export const notesPatchTool = tool({
  description:
    'Make a TARGETED edit to an existing document. Everything not named by an op is left exactly as it is — this is the ' +
    'correct way to change one paragraph, fix one table cell, or delete one block. Read the note first with notes_read to get block ids. ' +
    'Prefer this over rewriting a tab.',
  inputSchema: z.object({
    noteId: z.string(),
    ops: z.array(patchOpInput).describe('Ordered patch operations.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, ops }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const r = await patchNote(userId, noteId, ops as never)
    if (!r.ok) return { ok: false, error: r.error, changed: r.changed }
    return { ok: true, changed: r.changed, note: 'Only the named blocks changed.' }
  },
})

export const notesReadTool = tool({
  description:
    'Read a document as an addressable outline: one line per block, `[blockId] type — preview`. Use before any targeted edit. ' +
    'Pass `blockId` to get one block in full.',
  inputSchema: z.object({
    noteId: z.string(),
    tabId: z.string().optional().describe('Narrow to one tab.'),
    blockId: z.string().optional().describe('Return this block\'s full payload instead of the outline.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, tabId, blockId }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    if (blockId) {
      const note = await getNote(userId, noteId)
      if (!note) return { ok: false, error: 'note not found' }
      const hit = findBlock(note.doc, blockId)
      if (!hit) return { ok: false, error: `block ${blockId} not found` }
      return { ok: true, block: hit.block, tabId: hit.tab.id }
    }
    const outline = await readNoteForModel(userId, noteId, tabId)
    if (!outline) return { ok: false, error: 'note not found' }
    return { ok: true, outline }
  },
})

export const notesTabsTool = tool({
  description: 'Add or rename a tab in a document.',
  inputSchema: z.object({
    noteId: z.string(),
    action: z.enum(['add', 'rename']),
    title: z.string(),
    tabId: z.string().optional().describe('Required for rename.'),
    depth: z.number().optional().describe('0 = top level, 1 = nested under the previous tab.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, action, title, tabId, depth }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    if (action === 'add') {
      const id = await addNoteTab(userId, noteId, title, depth ?? 0)
      return id ? { ok: true, tabId: id } : { ok: false, error: 'could not add tab (note not found or at tab limit)' }
    }
    if (!tabId) return { ok: false, error: 'rename needs a tabId' }
    const ok = await renameNoteTab(userId, noteId, tabId, title)
    return ok ? { ok: true } : { ok: false, error: 'could not rename tab' }
  },
})

export const notesListTool = tool({
  description:
    "List or search the user's documents. Call with `query` when they refer to a note by name or topic ('my study guide', 'the pitch doc') " +
    '— matching is on title, byline and the text inside the note, so a topic word works. Call with no query to see everything, newest first.',
  inputSchema: z.object({
    query: z.string().optional().describe('Words to match against titles, bylines and note content.'),
    limit: z.number().optional(),
  }),
  contextSchema: ctxSchema,
  execute: async ({ query, limit }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const rows = await listNotes(userId, { limit: limit ?? 25, threadId: getThreadId(context) })
    const q = query?.trim().toLowerCase()
    const matched = q
      ? rows.filter(
          (n) => n.title.toLowerCase().includes(q) || (n.byline ?? '').toLowerCase().includes(q),
        )
      : rows
    // A title/byline miss is not a definitive miss: fall back to the note body,
    // which is what someone means by "search my notes".
    let bodyHits: { id: string; title: string; preview: string }[] = []
    if (q && matched.length === 0) {
      for (const n of rows.slice(0, 20)) {
        const text = await searchNoteBody(userId, n.id, q)
        if (text) bodyHits.push({ id: n.id, title: n.title, preview: text })
      }
    }
    return {
      ok: true,
      notes: matched.map((n) => ({
        id: n.id,
        title: n.title,
        byline: n.byline,
        updatedAt: n.updatedAt.toISOString(),
        tabs: n.tabCount,
        blocks: n.blockCount,
      })),
      ...(bodyHits.length > 0 ? { matchesInBody: bodyHits } : {}),
      ...(rows.length === 0 ? { note: 'This user has no documents yet.' } : {}),
    }
  },
})

export const notesCommentTool = tool({
  description:
    'Leave a comment on a block of a document — a note about a claim, a question for the user, a flag. Anchor it to a block id ' +
    'so it appears beside the right thing. To read existing comments use action "list".',
  inputSchema: z.object({
    noteId: z.string(),
    action: z.enum(['add', 'list', 'reply']).optional(),
    blockId: z.string().optional(),
    body: z.string().optional().describe('The comment text.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, action = 'add', blockId, body }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    if (action === 'list') {
      const comments = await listComments(userId, noteId)
      return { ok: true, comments }
    }
    if (!body) return { ok: false, error: 'body is required' }
    let anchorText: string | null = null
    if (blockId) {
      const note = await getNote(userId, noteId)
      const hit = note ? findBlock(note.doc, blockId) : null
      if (!hit) return { ok: false, error: `block ${blockId} not found` }
      anchorText = JSON.stringify(hit.block).slice(0, 160)
    }
    const r = await addComment(userId, noteId, { blockId, anchorText, body, author: 'assistant' })
    return r ? { ok: true, commentId: r.id } : { ok: false, error: 'note not found' }
  },
})

export const notesReplaceDocTool = tool({
  description:
    'Replace the ENTIRE document body. Destructive — use only when the user asks to rewrite a note from scratch. ' +
    'For any normal change use notes_patch.',
  inputSchema: z.object({
    noteId: z.string(),
    tabs: z.array(z.record(z.string(), z.unknown())).describe('Full tab list: [{id?,title,depth?,blocks[]}].'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, tabs }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    capGuard(tabs)
    const ok = await saveNoteDoc(userId, noteId, tabs)
    return ok ? { ok: true } : { ok: false, error: 'note not found' }
  },
})

export const notesStrReplaceTool = tool({
  description:
    'Edit a document by finding exact text and putting different text. This is the easiest way to change a document: no prior read needed, ' +
    'and it is precise because the text must match exactly. Pass several replacements in one call to make many edits at once. ' +
    'A match must be UNIQUE — if the text appears more than once you get an error telling you so, so quote more surrounding text ' +
    'to make it unique, or pass all: true to change every occurrence. Only prose-bearing fields are touched (text, headings, list items, ' +
    'table cell text, latex, captions) — chart data and chips are structured and are not modified by this.',
  inputSchema: z.object({
    noteId: z.string(),
    replacements: z
      .array(
        z.object({
          oldText: z.string().describe('Exact text currently in the document.'),
          newText: z.string().describe('What to put there. Empty string deletes the text.'),
          all: z.boolean().optional().describe('Replace every occurrence instead of requiring uniqueness.'),
        }),
      )
      .min(1)
      .describe('One or more replacements, applied in order.'),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, replacements }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const r = await strReplaceNote(userId, noteId, replacements)
    return r
  },
})

/** Find text in a note — the search half of string-replace editing. */
export const notesFindTool = tool({
  description:
    'Find text in a document. Returns the blocks that contain it, with their ids and a short preview. Use before a string replace when you are ' +
    'not sure of the exact wording, or to check whether the text exists at all.',
  inputSchema: z.object({
    noteId: z.string(),
    query: z.string(),
  }),
  contextSchema: ctxSchema,
  execute: async ({ noteId, query }, { context }: ExecuteOptions) => {
    const userId = getUserId(context)
    const note = await getNote(userId, noteId)
    if (!note) return { ok: false, error: 'note not found' }
    const { findText } = await import('#/lib/notes/blocks')
    const hits = findText(note.doc, query)
    return { ok: true, matches: hits, note: hits.length === 0 ? 'No match. The text may differ in wording or punctuation.' : undefined }
  },
})

/** Every notes tool, for registration and for the code-mode host map. */
export const NOTES_TOOLS = {
  notes_create: notesCreateTool,
  notes_outline: notesOutlineTool,
  notes_append: notesAppendTool,
  notes_patch: notesPatchTool,
  notes_str_replace: notesStrReplaceTool,
  notes_find: notesFindTool,
  notes_read: notesReadTool,
  notes_tabs: notesTabsTool,
  notes_list: notesListTool,
  notes_comment: notesCommentTool,
  notes_replace_doc: notesReplaceDocTool,
}

export const NOTES_TOOL_NAMES = Object.keys(NOTES_TOOLS)

/** Sanity check used by tests: every tool needs a context and an execute. */
export function notesToolContext(userId: string) {
  return Object.fromEntries(NOTES_TOOL_NAMES.map((n) => [n, { userId }]))
}

export { parseDoc }
