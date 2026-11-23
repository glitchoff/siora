import { describe, expect, it } from 'vitest'
import {
  applyPatch,
  applyStrReplace,
  blockPreview,
  docForModel,
  docToMarkdown,
  findBlock,
  findText,
  outlineBlocks,
  parseBlock,
  parseDoc,
  payloadBytes,
  type NoteDoc,
} from './blocks'

const doc = (): NoteDoc => [
  {
    id: 'tab_1',
    title: 'Tab 1',
    depth: 0,
    blocks: [
      { id: 'b1', type: 'heading', level: 2, text: 'Intro' },
      { id: 'b2', type: 'text', text: 'Hello **world**' },
    ],
  },
]

describe('parseBlock', () => {
  it('rejects an unknown type', () => {
    expect(parseBlock({ type: 'nope' })).toBeNull()
  })

  it('rejects a non-object', () => {
    expect(parseBlock(null)).toBeNull()
    expect(parseBlock('text')).toBeNull()
  })

  it('assigns an id when one is missing', () => {
    const b = parseBlock({ type: 'text', text: 'hi' })
    expect(b).not.toBeNull()
    expect(b && 'id' in b && b.id).toBeTruthy()
  })

  it('clamps a heading level into 1-4', () => {
    const b = parseBlock({ type: 'heading', level: 9, text: 'x' })
    expect(b).toMatchObject({ type: 'heading', level: 2 })
  })

  it('coerces table cells and keeps chips', () => {
    const b = parseBlock({
      type: 'table',
      header: ['A', 'B'],
      rows: [[{ text: 'x', chip: { label: 'Done', tone: 'success' } }, 'plain']],
    })
    expect(b).toMatchObject({ type: 'table' })
    const table = b as Extract<typeof b, { type: 'table' }>
    expect(table.rows[0][0]).toMatchObject({ chip: { label: 'Done', tone: 'success' } })
    expect(table.rows[0][1]).toEqual({ text: 'plain' })
  })

  it('drops an invalid chip tone to neutral', () => {
    const b = parseBlock({ type: 'table', header: ['A'], rows: [[{ text: '', chip: { label: 'x', tone: 'bogus' } }]] })
    const table = b as Extract<typeof b, { type: 'table' }>
    expect(table.rows[0][0].chip?.tone).toBe('neutral')
  })

  it('defaults an unknown chart kind to bar', () => {
    const b = parseBlock({ type: 'chart', kind: 'radar', title: 't', data: [{ label: 'a', value: 1 }] })
    expect(b).toMatchObject({ type: 'chart', kind: 'bar' })
  })
})

describe('applyPatch', () => {
  it('replaces exactly one block and leaves the rest untouched', () => {
    const r = applyPatch(doc(), [{ op: 'replace', blockId: 'b2', block: { type: 'text', text: 'Changed' } }])
    expect(r.ok).toBe(true)
    expect(r.doc[0].blocks[0]).toMatchObject({ id: 'b1', text: 'Intro' })
    expect(r.doc[0].blocks[1]).toMatchObject({ id: 'b2', text: 'Changed' })
  })

  it('keeps the block id on replace', () => {
    const r = applyPatch(doc(), [{ op: 'replace', blockId: 'b2', block: { type: 'text', text: 'x' } }])
    expect(r.doc[0].blocks[1].id).toBe('b2')
  })

  it('appends blocks in order', () => {
    const r = applyPatch(doc(), [{ op: 'insert', blocks: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }])
    expect(r.doc[0].blocks).toHaveLength(4)
    expect(r.doc[0].blocks[2]).toMatchObject({ text: 'a' })
    expect(r.doc[0].blocks[3]).toMatchObject({ text: 'b' })
  })

  it('inserts at an index', () => {
    const r = applyPatch(doc(), [{ op: 'insert', index: 0, blocks: [{ type: 'divider' }] }])
    expect(r.doc[0].blocks[0]).toMatchObject({ type: 'divider' })
    expect(r.doc[0].blocks[1]).toMatchObject({ id: 'b1' })
  })

  it('deletes a block', () => {
    const r = applyPatch(doc(), [{ op: 'delete', blockId: 'b1' }])
    expect(r.doc[0].blocks.map((b) => b.id)).toEqual(['b2'])
  })

  it('moves a block', () => {
    const r = applyPatch(doc(), [{ op: 'move', blockId: 'b2', toIndex: 0 }])
    expect(r.doc[0].blocks.map((b) => b.id)).toEqual(['b2', 'b1'])
  })

  it('fails cleanly on an unknown block id', () => {
    const r = applyPatch(doc(), [{ op: 'delete', blockId: 'nope' }])
    expect(r.ok).toBe(false)
    expect(r.error).toContain('not found')
  })

  it('does not mutate the input document', () => {
    const before = doc()
    applyPatch(before, [{ op: 'delete', blockId: 'b1' }])
    expect(before[0].blocks).toHaveLength(2)
  })

  it('reports what changed', () => {
    const r = applyPatch(doc(), [{ op: 'delete', blockId: 'b1' }])
    expect(r.changed[0]).toContain('deleted')
  })
})

describe('outlineBlocks', () => {
  it('turns headings into placeholder blocks with ids', () => {
    const blocks = outlineBlocks(['A', 'B'])
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 2, text: 'A' })
    expect(blocks[0].id).toBeTruthy()
    expect(blocks[0].id).not.toBe(blocks[1].id)
  })
})

describe('docForModel', () => {
  it('emits addressable block ids', () => {
    const out = docForModel(doc())
    expect(out).toContain('[b1]')
    expect(out).toContain('[b2]')
    expect(out).toContain('<tab id="tab_1"')
  })

  it('previews a block compactly', () => {
    expect(blockPreview({ id: 'x', type: 'text', text: 'a'.repeat(300) }, 20)).toContain('…')
  })
})

describe('findBlock', () => {
  it('finds a block across tabs', () => {
    expect(findBlock(doc(), 'b2')?.block).toMatchObject({ id: 'b2' })
    expect(findBlock(doc(), 'missing')).toBeNull()
  })
})

describe('docToMarkdown', () => {
  it('renders headings, tasks and tables', () => {
    const md = docToMarkdown('My Doc', [
      {
        id: 't',
        title: 'Tab 1',
        depth: 0,
        blocks: [
          { id: '1', type: 'heading', level: 2, text: 'Section' },
          { id: '2', type: 'tasks', items: [{ text: 'done', done: true }, { text: 'todo', done: false }] },
          { id: '3', type: 'table', header: ['A', 'B'], rows: [[{ text: 'x' }, { text: 'y' }]] },
        ],
      },
    ])
    expect(md).toContain('# My Doc')
    expect(md).toContain('### Section')
    expect(md).toContain('- [x] done')
    expect(md).toContain('- [ ] todo')
    expect(md).toContain('| A | B |')
  })

  it('escapes a pipe inside a table cell', () => {
    const md = docToMarkdown('T', [
      { id: 't', title: 'Tab 1', depth: 0, blocks: [{ id: '1', type: 'table', header: ['A'], rows: [[{ text: 'a|b' }]] }] },
    ])
    expect(md).toContain('a\\|b')
  })
})

describe('parseDoc', () => {
  it('returns an empty doc for garbage', () => {
    expect(parseDoc(null)).toEqual([])
    expect(parseDoc('x')).toEqual([])
  })

  it('normalises tabs and caps', () => {
    const d = parseDoc([{ title: '', blocks: [{ type: 'text', text: 'hi' }] }])
    expect(d).toHaveLength(1)
    expect(d[0].title).toBe('Untitled')
    expect(d[0].id).toBeTruthy()
    expect(d[0].blocks).toHaveLength(1)
  })
})

describe('applyStrReplace', () => {
  it('replaces exact text in a text block', () => {
    const r = applyStrReplace(doc(), [{ oldText: 'Hello **world**', newText: 'Hello there' }])
    expect(r.ok).toBe(true)
    expect(r.doc[0].blocks[1]).toMatchObject({ id: 'b2', text: 'Hello there' })
  })

  it('leaves every other block untouched', () => {
    const r = applyStrReplace(doc(), [{ oldText: 'Hello **world**', newText: 'x' }])
    expect(r.doc[0].blocks[0]).toMatchObject({ id: 'b1', text: 'Intro' })
  })

  it('applies several replacements in one call', () => {
    const r = applyStrReplace(doc(), [
      { oldText: 'Intro', newText: 'Introduction' },
      { oldText: 'Hello **world**', newText: 'Hi' },
    ])
    expect(r.ok).toBe(true)
    expect(r.changed).toHaveLength(2)
    expect(r.doc[0].blocks[0]).toMatchObject({ text: 'Introduction' })
    expect(r.doc[0].blocks[1]).toMatchObject({ text: 'Hi' })
  })

  it('fails when the text is not found', () => {
    const r = applyStrReplace(doc(), [{ oldText: 'nope', newText: 'x' }])
    expect(r.ok).toBe(false)
    expect(r.error).toContain('not found')
  })

  it('refuses an ambiguous match rather than guessing', () => {
    const d = doc()
    ;(d[0].blocks as any[]).push({ id: 'b3', type: 'text', text: 'Intro again' })
    const r = applyStrReplace(d, [{ oldText: 'Intro', newText: 'X' }])
    expect(r.ok).toBe(false)
    expect(r.error).toContain('2 times')
  })

  it('replaces every occurrence when all is set', () => {
    const d = doc()
    ;(d[0].blocks as any[]).push({ id: 'b3', type: 'text', text: 'Intro again' })
    const r = applyStrReplace(d, [{ oldText: 'Intro', newText: 'X', all: true }])
    expect(r.ok).toBe(true)
    expect(r.doc[0].blocks[0]).toMatchObject({ text: 'X' })
    expect(r.doc[0].blocks[2]).toMatchObject({ text: 'X again' })
  })

  it('replaces inside table cells but not chips', () => {
    const d: NoteDoc = [
      {
        id: 't',
        title: 'Tab 1',
        depth: 0,
        blocks: [
          {
            id: 'tb',
            type: 'table',
            header: ['A'],
            rows: [[{ text: 'old value' }, { text: '', chip: { label: 'old value', tone: 'success' } }]],
          } as never,
        ],
      },
    ]
    const r = applyStrReplace(d, [{ oldText: 'old value', newText: 'new value' }])
    expect(r.ok).toBe(true)
    const row = (r.doc[0].blocks[0] as any).rows[0]
    expect(row[0].text).toBe('new value')
    expect(row[1].chip.label).toBe('old value')
  })

  it('replaces in list items and task text', () => {
    const d: NoteDoc = [
      {
        id: 't',
        title: 'Tab 1',
        depth: 0,
        blocks: [
          { id: 'l', type: 'list', ordered: false, items: ['alpha', 'beta'] },
          { id: 'k', type: 'tasks', items: [{ text: 'alpha', done: false }] },
        ],
      },
    ]
    const r = applyStrReplace(d, [{ oldText: 'alpha', newText: 'gamma', all: true }])
    expect(r.ok).toBe(true)
    expect((r.doc[0].blocks[0] as any).items[0]).toBe('gamma')
    expect((r.doc[0].blocks[1] as any).items[0].text).toBe('gamma')
  })

  it('removes a text block emptied by the replacement', () => {
    const d: NoteDoc = [
      { id: 't', title: 'Tab 1', depth: 0, blocks: [{ id: 'x', type: 'text', text: 'only text' }] },
    ]
    const r = applyStrReplace(d, [{ oldText: 'only text', newText: '' }])
    expect(r.ok).toBe(true)
    expect(r.doc[0].blocks).toHaveLength(0)
  })

  it('does not mutate the input', () => {
    const before = doc()
    applyStrReplace(before, [{ oldText: 'Intro', newText: 'X' }])
    expect(before[0].blocks[0]).toMatchObject({ text: 'Intro' })
  })
})

describe('findText', () => {
  it('returns the blocks containing the text', () => {
    const hits = findText(doc(), 'Hello')
    expect(hits).toHaveLength(1)
    expect(hits[0].blockId).toBe('b2')
  })

  it('returns nothing for absent text', () => {
    expect(findText(doc(), 'zzz')).toHaveLength(0)
  })
})

describe('payloadBytes', () => {
  it('measures utf-8 bytes', () => {
    expect(payloadBytes('ab')).toBe(4)
    expect(payloadBytes('é')).toBe(4)
  })
})
