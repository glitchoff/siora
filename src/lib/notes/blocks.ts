/**
 * The Notes block model.
 *
 * A note is a list of **tabs**; a tab is a list of **blocks**. Blocks are the
 * unit of everything: rendering, editing, commenting, and the model's targeted
 * edits. That is the whole reason this is not markdown — "change only what was
 * asked" is only possible if a thing can be addressed, and a markdown blob has
 * no addresses.
 *
 * Every block is `{ id, type, ...payload }`. `id` is stable across edits, so a
 * comment can anchor to it and a model can replace exactly one of them.
 *
 * This module is pure: no DB, no React, no DOM. The server validates with it,
 * the client renders with it, and the model's tool output is shaped by it.
 */

export const BLOCK_TYPES = [
  'heading',
  'text',
  'list',
  'tasks',
  'table',
  'chart',
  'diagram',
  'latex',
  'csv',
  'image',
  'callout',
  'quote',
  'divider',
] as const

export type BlockType = (typeof BLOCK_TYPES)[number]

/** Inline content is markdown-lite: **bold**, *italic*, `code`, [link](url). */
export interface TextBlock {
  id: string
  type: 'heading'
  /** 1–4. Drives h2–h5 in the document (h1 is the note title). */
  level: 1 | 2 | 3 | 4
  text: string
}

export interface ProseBlock {
  id: string
  type: 'text'
  text: string
}

export interface ListBlock {
  id: string
  type: 'list'
  ordered: boolean
  items: string[]
}

export interface TasksBlock {
  id: string
  type: 'tasks'
  items: { text: string; done: boolean }[]
}

/** A chip is a coloured label cell — statuses, owners, priorities. */
export interface Chip {
  label: string
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
}

export interface TableCell {
  /** Plain text. A cell that is exactly one chip renders as a chip. */
  text: string
  chip?: Chip
}

export interface TableBlock {
  id: string
  type: 'table'
  /** First row is the header. Column widths are fractions that sum to 1. */
  header: string[]
  rows: TableCell[][]
  /** Optional per-column type hint for the editor (text | chip | date). */
  columns?: { type: 'text' | 'chip' | 'date' }[]
}

export type ChartKind = 'bar' | 'line' | 'area' | 'donut'

export interface ChartBlock {
  id: string
  type: 'chart'
  kind: ChartKind
  /** A finding-led title, e.g. "Churn fell by a third after March". */
  title: string
  data: { label: string; value: number }[]
  /** Optional caption / as-of line. */
  note?: string
}

export type DiagramKind =
  | 'flow'
  | 'architecture'
  | 'quadrant'
  | 'funnel'
  | 'timeline'
  | 'tree'
  | 'roadmap'

export interface DiagramNode {
  id: string
  label: string
  /** Optional secondary line. */
  detail?: string
  /** Column/row index for grid-ish kinds; ignored by flow. */
  x?: number
  y?: number
}

export interface DiagramBlock {
  id: string
  type: 'diagram'
  kind: DiagramKind
  title?: string
  nodes: DiagramNode[]
  edges?: { from: string; to: string; label?: string }[]
}

export interface LatexBlock {
  id: string
  type: 'latex'
  /** LaTeX source, rendered with KaTeX. Display mode. */
  source: string
  caption?: string
}

export interface CsvBlock {
  id: string
  type: 'csv'
  /** Raw CSV text; the editor parses it into a grid. */
  source: string
}

export interface ImageBlock {
  id: string
  type: 'image'
  url: string
  alt?: string
  caption?: string
  width?: number
}

export interface CalloutBlock {
  id: string
  type: 'callout'
  tone: 'note' | 'warning' | 'success' | 'danger'
  title?: string
  text: string
}

export interface QuoteBlock {
  id: string
  type: 'quote'
  text: string
  attribution?: string
}

export interface DividerBlock {
  id: string
  type: 'divider'
}

export type Block =
  | TextBlock
  | ProseBlock
  | ListBlock
  | TasksBlock
  | TableBlock
  | ChartBlock
  | DiagramBlock
  | LatexBlock
  | CsvBlock
  | ImageBlock
  | CalloutBlock
  | QuoteBlock
  | DividerBlock

export interface NoteTab {
  id: string
  title: string
  /** Nesting depth for the tab strip. 0 = top level. */
  depth?: number
  blocks: Block[]
}

/** The document itself, as stored in `notes.tabs` jsonb. */
export type NoteDoc = NoteTab[]

// ---------------------------------------------------------------- limits

/**
 * Per-write cap, copied deliberately from Claude Docs (32 KB).
 *
 * A note is one jsonb column. A single unbounded write is one failed request
 * away from losing the document, and a model that writes 200 KB in one turn
 * also burns the context it was supposed to save. Long docs get chunked.
 */
export const NOTES_WRITE_CAP_BYTES = 32 * 1024
export const NOTES_MAX_TABS = 20
export const NOTES_MAX_BLOCKS_PER_TAB = 400

export function payloadBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

// ---------------------------------------------------------------- ids

let counter = 0

/** Short, stable, collision-resistant enough for a document's block ids. */
export function newBlockId(prefix = 'b'): string {
  counter = (counter + 1) % 1_000_000
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(3, '0')}${Math.random()
    .toString(36)
    .slice(2, 6)}`
}

// ---------------------------------------------------------------- parsing

const ALLOWED_TONES = new Set(['neutral', 'accent', 'success', 'warning', 'danger'])

function str(value: unknown, max = 20_000): string {
  if (typeof value !== 'string') return ''
  return value.slice(0, max)
}

function strArray(value: unknown, max = 200): string[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, max).map((v) => str(v))
}

/**
 * Coerce anything into a valid block, or `null` if it cannot be one.
 *
 * Deliberately forgiving: a model will get a field wrong, and dropping the
 * whole note because one chart had `data` as an object instead of an array is
 * the wrong trade. Unknown `type` is the only hard rejection.
 */
export function parseBlock(raw: unknown): Block | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  const type = input.type
  if (typeof type !== 'string' || !BLOCK_TYPES.includes(type as BlockType)) return null
  const id = typeof input.id === 'string' && input.id ? input.id : newBlockId()

  switch (type as BlockType) {
    case 'heading': {
      const level = Number(input.level)
      return {
        id,
        type: 'heading',
        level: (level >= 1 && level <= 4 ? Math.round(level) : 2) as 1 | 2 | 3 | 4,
        text: str(input.text),
      }
    }
    case 'text':
      return { id, type: 'text', text: str(input.text) }
    case 'list':
      return { id, type: 'list', ordered: Boolean(input.ordered), items: strArray(input.items, 300) }
    case 'tasks': {
      const items = Array.isArray(input.items) ? input.items : []
      return {
        id,
        type: 'tasks',
        items: items.slice(0, 300).map((it) => {
          const o = (it ?? {}) as Record<string, unknown>
          return { text: str(o.text, 4000), done: Boolean(o.done) }
        }),
      }
    }
    case 'table': {
      const header = strArray(input.header, 20)
      const rowsRaw = Array.isArray(input.rows) ? input.rows : []
      const rows = rowsRaw.slice(0, 500).map((r) => {
        const cells = Array.isArray(r) ? r : []
        return cells.slice(0, header.length || 20).map((c) => {
          if (c && typeof c === 'object') {
            const o = c as Record<string, unknown>
            const chipRaw = o.chip as Record<string, unknown> | undefined
            const chip =
              chipRaw && typeof chipRaw === 'object' && typeof chipRaw.label === 'string'
                ? {
                    label: str(chipRaw.label, 80),
                    tone: (ALLOWED_TONES.has(String(chipRaw.tone)) ? chipRaw.tone : 'neutral') as Chip['tone'],
                  }
                : undefined
            return { text: str(o.text, 4000), ...(chip ? { chip } : {}) }
          }
          return { text: str(c, 4000) }
        })
      })
      const columns = Array.isArray(input.columns)
        ? input.columns.slice(0, header.length).map((c) => {
            const t = (c as Record<string, unknown>)?.type
            return { type: t === 'chip' || t === 'date' ? t : 'text' } as NonNullable<TableBlock['columns']>[number]
          })
        : undefined
      return { id, type: 'table', header, rows, ...(columns ? { columns } : {}) }
    }
    case 'chart': {
      const kind = input.kind
      const data = Array.isArray(input.data) ? input.data : []
      return {
        id,
        type: 'chart',
        kind: (['bar', 'line', 'area', 'donut'].includes(String(kind)) ? kind : 'bar') as ChartKind,
        title: str(input.title, 300),
        note: input.note ? str(input.note, 300) : undefined,
        data: data.slice(0, 60).map((d) => {
          const o = (d ?? {}) as Record<string, unknown>
          return { label: str(o.label, 120), value: Number(o.value) || 0 }
        }),
      }
    }
    case 'diagram': {
      const nodes = Array.isArray(input.nodes) ? input.nodes : []
      const edges = Array.isArray(input.edges) ? input.edges : []
      return {
        id,
        type: 'diagram',
        kind: (['flow', 'architecture', 'quadrant', 'funnel', 'timeline', 'tree', 'roadmap'].includes(String(input.kind))
          ? input.kind
          : 'flow') as DiagramKind,
        title: input.title ? str(input.title, 300) : undefined,
        nodes: nodes.slice(0, 40).map((n) => {
          const o = (n ?? {}) as Record<string, unknown>
          return {
            id: typeof o.id === 'string' && o.id ? o.id : newBlockId('n'),
            label: str(o.label, 200),
            detail: o.detail ? str(o.detail, 300) : undefined,
            x: o.x != null ? Number(o.x) : undefined,
            y: o.y != null ? Number(o.y) : undefined,
          }
        }),
        edges: edges.slice(0, 80).map((e) => {
          const o = (e ?? {}) as Record<string, unknown>
          return {
            from: str(o.from, 80),
            to: str(o.to, 80),
            label: o.label ? str(o.label, 120) : undefined,
          }
        }),
      }
    }
    case 'latex':
      return { id, type: 'latex', source: str(input.source, 8000), caption: input.caption ? str(input.caption, 300) : undefined }
    case 'csv':
      return { id, type: 'csv', source: str(input.source, 60_000) }
    case 'image':
      return {
        id,
        type: 'image',
        url: str(input.url, 2000),
        alt: input.alt ? str(input.alt, 300) : undefined,
        caption: input.caption ? str(input.caption, 300) : undefined,
        width: input.width != null ? Number(input.width) || undefined : undefined,
      }
    case 'callout': {
      const tone = input.tone
      return {
        id,
        type: 'callout',
        tone: (['note', 'warning', 'success', 'danger'].includes(String(tone)) ? tone : 'note') as CalloutBlock['tone'],
        title: input.title ? str(input.title, 200) : undefined,
        text: str(input.text),
      }
    }
    case 'quote':
      return {
        id,
        type: 'quote',
        text: str(input.text),
        attribution: input.attribution ? str(input.attribution, 200) : undefined,
      }
    case 'divider':
      return { id, type: 'divider' }
    default:
      return null
  }
}

export function parseBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return []
  return raw.map(parseBlock).filter((b): b is Block => b !== null)
}

/** Normalise a whole document: tabs, ids, caps. */
export function parseDoc(raw: unknown): NoteDoc {
  if (!Array.isArray(raw)) return []
  const tabs: NoteTab[] = []
  for (const t of raw.slice(0, NOTES_MAX_TABS)) {
    const o = (t ?? {}) as Record<string, unknown>
    const blocks = parseBlocks(o.blocks).slice(0, NOTES_MAX_BLOCKS_PER_TAB)
    tabs.push({
      id: typeof o.id === 'string' && o.id ? o.id : newBlockId('tab'),
      title: str(o.title, 120) || 'Untitled',
      depth: Number(o.depth) === 1 ? 1 : 0,
      blocks,
    })
  }
  return tabs
}

// ---------------------------------------------------------------- patch ops

export type PatchOp =
  | { op: 'replace'; blockId: string; block: unknown }
  | { op: 'insert'; tabId?: string; index?: number; blocks: unknown[] }
  | { op: 'delete'; blockId: string }
  | { op: 'move'; blockId: string; toIndex: number }

export interface PatchResult {
  ok: boolean
  doc: NoteDoc
  /** Human-readable account of what changed — echoed back to the model. */
  changed: string[]
  error?: string
}

/**
 * Apply targeted edits. This is the mechanism behind "change only what was
 * asked": every op names a block id, so nothing else in the document can move.
 */
export function applyPatch(doc: NoteDoc, ops: PatchOp[]): PatchResult {
  const next: NoteDoc = doc.map((t) => ({ ...t, blocks: [...t.blocks] }))
  const changed: string[] = []
  const firstTab = next[0]

  for (const op of ops) {
    if (op.op === 'insert') {
      const blocks = parseBlocks(op.blocks)
      if (blocks.length === 0) continue
      const tab = (op.tabId ? next.find((t) => t.id === op.tabId) : firstTab) ?? firstTab
      if (!tab) return { ok: false, doc, changed, error: 'note has no tabs to insert into' }
      const index = op.index == null ? tab.blocks.length : Math.max(0, Math.min(op.index, tab.blocks.length))
      tab.blocks.splice(index, 0, ...blocks)
      changed.push(`inserted ${blocks.length} block(s) into "${tab.title}"`)
      continue
    }
    // The rest address a block by id.
    let found = false
    for (const tab of next) {
      const i = tab.blocks.findIndex((b) => b.id === (op as { blockId: string }).blockId)
      if (i === -1) continue
      found = true
      if (op.op === 'replace') {
        const replacement = parseBlock({ ...(op.block as Record<string, unknown>), id: op.blockId })
        if (!replacement) return { ok: false, doc, changed, error: `invalid replacement for ${op.blockId}` }
        tab.blocks[i] = replacement
        changed.push(`replaced ${replacement.type} ${op.blockId}`)
      } else if (op.op === 'delete') {
        tab.blocks.splice(i, 1)
        changed.push(`deleted ${op.blockId}`)
      } else if (op.op === 'move') {
        const [moved] = tab.blocks.splice(i, 1)
        const to = Math.max(0, Math.min(op.toIndex, tab.blocks.length))
        tab.blocks.splice(to, 0, moved)
        changed.push(`moved ${op.blockId} to ${to}`)
      }
      break
    }
    if (!found) return { ok: false, doc, changed, error: `block ${(op as { blockId: string }).blockId} not found` }
  }
  return { ok: true, doc: next, changed }
}

// ---------------------------------------------------------------- find & replace

export interface StrReplace {
  /** Exact text to find. Must be unique in the document unless `all` is set. */
  oldText: string
  /** What to put there. Empty string deletes it. */
  newText: string
  /** Replace every occurrence instead of requiring uniqueness. */
  all?: boolean
}

export interface StrReplaceResult {
  ok: boolean
  doc: NoteDoc
  /** One line per replacement, echoed to the model. */
  changed: string[]
  error?: string
}

/**
 * String-level editing: find `oldText`, put `newText`.
 *
 * This exists alongside block-id patching because the two suit different jobs.
 * Block ids are precise but require a read first; string replace is what a
 * model reaches for naturally ("change the revenue figure to 31k") and needs no
 * prior read. Both are supported; neither replaces the other.
 *
 * A match is required to be **unique** by default. Replacing the first of three
 * identical paragraphs is almost never what was meant, and silently doing it is
 * how a document quietly loses a section.
 */
export function applyStrReplace(doc: NoteDoc, ops: StrReplace[]): StrReplaceResult {
  const changed: string[] = []
  const next: NoteDoc = doc.map((t) => ({
    ...t,
    blocks: t.blocks.map((b) => ({ ...b })),
  }))

  for (const op of ops) {
    const needle = op.oldText
    if (!needle) return { ok: false, doc, changed, error: 'oldText is empty' }

    let hits = 0
    let replacedAny = false

    for (const tab of next) {
      for (let i = 0; i < tab.blocks.length; i++) {
        const block = tab.blocks[i]
        const { next: updated, count } = replaceInBlock(block, needle, op.newText, Boolean(op.all))
        if (count === 0) continue
        hits += count
        replacedAny = true
        if (updated) tab.blocks[i] = updated
        else tab.blocks.splice(i, 1)
      }
    }

    if (!replacedAny) {
      return { ok: false, doc, changed, error: `text not found: "${needle.slice(0, 80)}"` }
    }
    if (hits > 1 && !op.all) {
      return {
        ok: false,
        doc,
        changed,
        error: `text appears ${hits} times — quote more context to make it unique, or pass all: true`,
      }
    }
    changed.push(`replaced ${hits} occurrence(s) of "${needle.slice(0, 40)}"`)
  }

  return { ok: true, doc: next, changed }
}

/**
 * Replace inside one block's text fields. Returns the updated block (or null
 * when it should be removed) and how many replacements happened.
 *
 * Only *text-bearing* fields are touched. Chart data, table chips and diagram
 * nodes are structured values, not prose — a blind JSON string-replace would
 * corrupt them.
 */
function replaceInBlock(
  block: Block,
  needle: string,
  replacement: string,
  all: boolean,
): { next: Block | null; count: number } {
  const doReplace = (s: string): { value: string; count: number } => {
    if (!s.includes(needle)) return { value: s, count: 0 }
    if (all) {
      const count = s.split(needle).length - 1
      return { value: s.split(needle).join(replacement), count }
    }
    const at = s.indexOf(needle)
    return { value: s.slice(0, at) + replacement + s.slice(at + needle.length), count: 1 }
  }

  switch (block.type) {
    case 'heading':
    case 'text':
    case 'callout':
    case 'quote': {
      const r = doReplace(block.text)
      if (r.count === 0) return { next: null, count: 0 }
      // A text block emptied by the replacement is removed — an invisible empty
      // block is a bug the user cannot see or click.
      if (block.type === 'text' && r.value.trim() === '') return { next: null, count: r.count }
      return { next: { ...block, text: r.value }, count: r.count }
    }
    case 'list':
    case 'tasks': {
      let count = 0
      const items = block.items.map((it) => {
        const src = typeof it === 'string' ? it : it.text
        const r = doReplace(src)
        count += r.count
        return typeof it === 'string' ? r.value : { ...it, text: r.value }
      })
      return count > 0 ? { next: { ...block, items } as Block, count } : { next: null, count: 0 }
    }
    case 'table': {
      let count = 0
      const rows = block.rows.map((row) =>
        row.map((cell) => {
          const r = doReplace(cell.text)
          count += r.count
          return r.count > 0 ? { ...cell, text: r.value } : cell
        }),
      )
      return count > 0 ? { next: { ...block, rows }, count } : { next: null, count: 0 }
    }
    case 'latex': {
      const r = doReplace(block.source)
      return r.count > 0 ? { next: { ...block, source: r.value }, count: r.count } : { next: null, count: 0 }
    }
    case 'image': {
      let count = 0
      const caption = block.caption ? doReplace(block.caption) : { value: undefined, count: 0 }
      count += caption.count
      const alt = block.alt ? doReplace(block.alt) : { value: undefined, count: 0 }
      count += alt.count
      return count > 0
        ? { next: { ...block, caption: caption.value, alt: alt.value }, count }
        : { next: null, count: 0 }
    }
    default:
      return { next: null, count: 0 }
  }
}

/** Find text across the document, for the model's search step. */
export function findText(doc: NoteDoc, needle: string, limit = 5): { blockId: string; type: string; preview: string }[] {
  const out: { blockId: string; type: string; preview: string }[] = []
  for (const tab of doc) {
    for (const b of tab.blocks) {
      const text = JSON.stringify(b)
      const at = text.toLowerCase().indexOf(needle.toLowerCase())
      if (at === -1) continue
      out.push({
        blockId: b.id,
        type: b.type,
        preview: text.slice(Math.max(0, at - 40), at + 80).replace(/[{}"]/g, ' ').replace(/\s+/g, ' ').trim(),
      })
      if (out.length >= limit) return out
    }
  }
  return out
}

// ---------------------------------------------------------------- outline

/**
 * Turn a set of headings into placeholder sections, so a doc can be created
 * empty and fill in visibly instead of appearing all at once at the end.
 */
export function outlineBlocks(headings: string[]): Block[] {
  return headings.slice(0, 40).map((h) => {
    const id = newBlockId()
    return { id, type: 'heading', level: 2, text: h } as TextBlock
  })
}

// ---------------------------------------------------------------- markdown

function escapeMd(s: string): string {
  return s.replace(/\|/g, '\\|')
}

function chipToMd(cell: TableCell): string {
  if (cell.chip) return `\`${cell.chip.label}\``
  return escapeMd(cell.text)
}

/** Serialise a document to Markdown — the export format and the canonical one. */
export function docToMarkdown(title: string, doc: NoteDoc): string {
  const out: string[] = [`# ${title}`, '']
  for (const tab of doc) {
    out.push(`## ${tab.title}`, '')
    for (const b of tab.blocks) {
      out.push(blockToMarkdown(b), '')
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

export function blockToMarkdown(b: Block): string {
  switch (b.type) {
    case 'heading':
      return `${'#'.repeat(Math.min(b.level + 1, 6))} ${b.text}`
    case 'text':
      return b.text
    case 'list':
      return b.items
        .map((it, i) => (b.ordered ? `${i + 1}. ${it}` : `- ${it}`))
        .join('\n')
    case 'tasks':
      return b.items.map((it) => `- [${it.done ? 'x' : ' '}] ${it.text}`).join('\n')
    case 'table': {
      const head = `| ${b.header.map(escapeMd).join(' | ')} |`
      const sep = `| ${b.header.map(() => '---').join(' | ')} |`
      const rows = b.rows.map((r) => `| ${r.map(chipToMd).join(' | ')} |`)
      return [head, sep, ...rows].join('\n')
    }
    case 'chart':
      return [
        `**${b.title}**`,
        '',
        b.data.map((d) => `- ${d.label}: ${d.value}`).join('\n'),
        b.note ? `\n_${b.note}_` : '',
      ]
        .join('\n')
        .trim()
    case 'diagram':
      return [`**${b.title ?? 'Diagram'}** (${b.kind})`, '', b.nodes.map((n) => `- ${n.label}`).join('\n')]
        .join('\n')
        .trim()
    case 'latex':
      return [`$$${b.source}$$`, b.caption ? `_${b.caption}_` : ''].filter(Boolean).join('\n\n')
    case 'csv':
      return ['```csv', b.source.trim(), '```'].join('\n')
    case 'image':
      return `![${b.alt ?? ''}](${b.url})${b.caption ? `\n\n_${b.caption}_` : ''}`
    case 'callout':
      return `> **${b.title ?? 'Note'}:** ${b.text}`
    case 'quote':
      return `> ${b.text}${b.attribution ? `\n>\n> — ${b.attribution}` : ''}`
    case 'divider':
      return '---'
    default:
      return ''
  }
}

/**
 * A compact, addressable view for the model.
 *
 * The model should not receive the full JSON of a 200-block doc every time it
 * reads one. It receives `[blockId] type — preview`, which is enough to decide
 * which block to replace and cheap enough to keep in context.
 */
export function docForModel(doc: NoteDoc, maxPreview = 120): string {
  const lines: string[] = []
  for (const tab of doc) {
    lines.push(`<tab id="${tab.id}" title="${tab.title}" depth="${tab.depth ?? 0}">`)
    for (const b of tab.blocks) {
      lines.push(`  [${b.id}] ${blockPreview(b, maxPreview)}`)
    }
    lines.push('</tab>')
  }
  return lines.join('\n')
}

export function blockPreview(b: Block, max = 120): string {
  const clip = (s: string) => {
    const one = s.replace(/\s+/g, ' ').trim()
    return one.length > max ? `${one.slice(0, max)}…` : one
  }
  switch (b.type) {
    case 'heading':
      return `heading(level ${b.level}): ${clip(b.text)}`
    case 'text':
      return `text: ${clip(b.text)}`
    case 'list':
      return `list(${b.items.length}${b.ordered ? ', ordered' : ''}): ${clip(b.items[0] ?? '')}`
    case 'tasks':
      return `tasks(${b.items.filter((i) => i.done).length}/${b.items.length} done): ${clip(b.items[0]?.text ?? '')}`
    case 'table':
      return `table(${b.rows.length}×${b.header.length}): ${clip(b.header.join(' | '))}`
    case 'chart':
      return `chart(${b.kind}, ${b.data.length} points): ${clip(b.title)}`
    case 'diagram':
      return `diagram(${b.kind}, ${b.nodes.length} nodes): ${clip(b.title ?? '')}`
    case 'latex':
      return `latex: ${clip(b.source)}`
    case 'csv':
      return `csv: ${clip(b.source.split('\n')[0] ?? '')}`
    case 'image':
      return `image: ${clip(b.alt ?? b.url)}`
    case 'callout':
      return `callout(${b.tone}): ${clip(b.text)}`
    case 'quote':
      return `quote: ${clip(b.text)}`
    case 'divider':
      return 'divider'
    default:
      return 'unknown'
  }
}

/** Find a block anywhere in the document. */
export function findBlock(doc: NoteDoc, blockId: string): { tab: NoteTab; block: Block; index: number } | null {
  for (const tab of doc) {
    const index = tab.blocks.findIndex((b) => b.id === blockId)
    if (index !== -1) return { tab, block: tab.blocks[index], index }
  }
  return null
}

/** The text a comment should quote when it anchors to a block. */
export function blockAnchorText(b: Block): string {
  return blockPreview(b, 160)
}
