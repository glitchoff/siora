'use client'

/**
 * A note, edited in the side pane.
 *
 * This is the document surface — not a preview of one. Clicking into a block
 * edits it, and the change is saved. The full-page route is gone on purpose:
 * there is one place a note is edited, and it is beside the chat that is
 * talking about it.
 *
 * Autosave is debounced and whole-document. The pane owns the document while it
 * is open, so a per-block write would race the model's targeted patches for the
 * same row.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowSquareOut,
  CircleNotch,
  DownloadSimple,
  Plus,
  CheckCircle,
} from '@phosphor-icons/react'
import type { NoteDoc } from '#/lib/notes/blocks'
import { newBlockId, parseDoc } from '#/lib/notes/blocks'
import { BlockView } from './block-view'

interface NoteData {
  id: string
  title: string
  byline: string | null
  doc: NoteDoc
  revision: number
}

const INSERTABLE = [
  { type: 'text', label: 'Text' },
  { type: 'heading', label: 'Heading' },
  { type: 'list', label: 'List' },
  { type: 'tasks', label: 'Task list' },
  { type: 'table', label: 'Table' },
  { type: 'chart', label: 'Chart' },
  { type: 'diagram', label: 'Diagram' },
  { type: 'latex', label: 'Formula' },
  { type: 'callout', label: 'Callout' },
  { type: 'divider', label: 'Divider' },
] as const

function makeBlock(type: string) {
  const id = newBlockId()
  switch (type) {
    case 'heading':
      return { id, type: 'heading', level: 2, text: '' } as const
    case 'list':
      return { id, type: 'list', ordered: false, items: [''] } as const
    case 'tasks':
      return { id, type: 'tasks', items: [{ text: '', done: false }] } as const
    case 'table':
      return {
        id,
        type: 'table',
        header: ['Column 1', 'Column 2'],
        rows: [[{ text: '' }, { text: '' }]],
      } as const
    case 'chart':
      return {
        id,
        type: 'chart',
        kind: 'bar',
        title: 'A finding, stated as a sentence',
        data: [
          { label: 'A', value: 10 },
          { label: 'B', value: 20 },
        ],
      } as const
    case 'diagram':
      return {
        id,
        type: 'diagram',
        kind: 'flow',
        nodes: [
          { id: newBlockId('n'), label: 'Step one' },
          { id: newBlockId('n'), label: 'Step two' },
        ],
      } as const
    case 'latex':
      return { id, type: 'latex', source: 'E = mc^2' } as const
    case 'callout':
      return { id, type: 'callout', tone: 'note', text: '' } as const
    case 'divider':
      return { id, type: 'divider' } as const
    default:
      return { id, type: 'text', text: '' } as const
  }
}

export function NoteEmbed({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<NoteData | null>(null)
  const [doc, setDoc] = useState<NoteDoc>([])
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [insertOpen, setInsertOpen] = useState(false)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    setNote(null)
    setError(null)
    dirtyRef.current = false
    fetch(`/api/notes/${noteId}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? 'This note no longer exists.' : 'Could not load the note.')
        return (await r.json()) as { note: NoteData }
      })
      .then((d) => {
        if (cancelled) return
        const parsed = parseDoc(d.note.doc)
        setNote({ ...d.note, doc: parsed })
        setDoc(parsed)
        setTitle(d.note.title)
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [noteId])

  // Debounced whole-document save.
  useEffect(() => {
    if (!dirtyRef.current || !note) return
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(async () => {
      setSaving(true)
      try {
        const res = await fetch(`/api/notes/${noteId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ doc, title }),
        })
        if (!res.ok) throw new Error()
        setSavedAt(new Date())
        dirtyRef.current = false
      } catch {
        // Leave it dirty so the next edit retries.
      } finally {
        setSaving(false)
      }
    }, 800)
    return () => clearTimeout(timerRef.current)
  }, [doc, title, noteId, note])

  const touch = () => {
    dirtyRef.current = true
  }

  const blocks = doc[0]?.blocks ?? []

  const updateBlock = useCallback((blockId: string, block: unknown) => {
    touch()
    setDoc((d) => [{ ...d[0], blocks: (d[0]?.blocks ?? []).map((b) => (b.id === blockId ? (block as typeof b) : b)) }])
  }, [])

  const deleteBlock = useCallback((blockId: string) => {
    touch()
    setDoc((d) => [{ ...d[0], blocks: (d[0]?.blocks ?? []).filter((b) => b.id !== blockId) }])
  }, [])

  const insertBlock = (type: string) => {
    touch()
    setDoc((d) => [{ ...d[0], blocks: [...(d[0]?.blocks ?? []), makeBlock(type) as never] }])
    setInsertOpen(false)
  }

  if (error) {
    return <p className="p-6 text-center text-sm text-muted-foreground">{error}</p>
  }

  if (!note) {
    return (
      <div className="flex h-full items-center justify-center">
        <CircleNotch className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The document's own bar: title, save state, menu. */}
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border/40 px-2">
        <input
          value={title}
          onChange={(e) => {
            touch()
            setTitle(e.target.value)
          }}
          className="min-w-0 flex-1 truncate bg-transparent text-sm font-medium outline-none"
          placeholder="Untitled"
        />
        <span className="hidden shrink-0 items-center gap-1 text-[11px] text-muted-foreground sm:flex">
          {saving ? (
            'Saving…'
          ) : savedAt ? (
            <>
              <CheckCircle className="size-3" /> Saved
            </>
          ) : null}
        </span>
        <a
          href={`/api/notes/${noteId}/export?format=md`}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Export as Markdown"
        >
          <DownloadSimple className="size-3.5" />
        </a>
        <a
          href={`/api/notes/${noteId}/export?format=html`}
          target="_blank"
          rel="noreferrer"
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Open as HTML"
        >
          <ArrowSquareOut className="size-3.5" />
        </a>
      </div>

      <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto w-full max-w-2xl px-4 py-5 md:px-6">
          {note.byline && <p className="mb-3 text-xs italic text-muted-foreground">{note.byline}</p>}

          <div className="space-y-1">
            {blocks.map((b) => (
              <BlockView
                key={b.id}
                block={b}
                onChange={(next) => updateBlock(b.id, next)}
                onDelete={() => deleteBlock(b.id)}
                onComment={() => {}}
              />
            ))}
          </div>

          {blocks.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Empty document. Add a block, or ask Siora to write it.
            </p>
          )}

          <div className="relative mt-3">
            <button
              type="button"
              onClick={() => setInsertOpen((o) => !o)}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-3.5" /> Add block
            </button>
            {insertOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setInsertOpen(false)} />
                <div className="absolute bottom-8 left-0 z-50 grid w-44 gap-0.5 rounded-lg border border-border/60 bg-popover p-1 shadow-lg">
                  {INSERTABLE.map((m) => (
                    <button
                      key={m.type}
                      type="button"
                      onClick={() => insertBlock(m.type)}
                      className="rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </article>
      </div>
    </div>
  )
}

