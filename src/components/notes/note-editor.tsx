'use client'

/**
 * The document canvas.
 *
 * Layout: a title header with a menu (export / delete), a tab strip, the block
 * column, and an optional comment rail. Autosave is debounced and whole-document
 * ΓÇö the editor owns the document, so a per-block write would fight the model's
 * targeted patches for the same row.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import {
  Plus,
  DotsThree,
  DownloadSimple,
  Trash,
  CaretDown,
  ChatCircle,
  PencilLine,
  CheckCircle,
  ArrowLeft,
  FileArrowDown,
} from '@phosphor-icons/react'
import type { Block, NoteDoc, NoteTab } from '#/lib/notes/blocks'
import { newBlockId, parseDoc } from '#/lib/notes/blocks'
import { cn } from '#/lib/utils'
import { BlockView } from './block-view'
import { CommentRail, type CommentRow } from './comment-rail'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'
import { toast } from 'sonner'

interface NoteData {
  id: string
  title: string
  byline: string | null
  doc: NoteDoc
  revision: number
  updatedAt: string
}

const BLOCK_MENU: { type: string; label: string; hint: string }[] = [
  { type: 'text', label: 'Text', hint: 'A paragraph' },
  { type: 'heading', label: 'Heading', hint: 'Section heading' },
  { type: 'list', label: 'List', hint: 'Bulleted list' },
  { type: 'tasks', label: 'Task list', hint: 'Ticks that persist' },
  { type: 'table', label: 'Table', hint: 'Rows, columns, chips' },
  { type: 'chart', label: 'Chart', hint: 'Bar, line, area, donut' },
  { type: 'diagram', label: 'Diagram', hint: 'Flow, funnel, timelineΓÇª' },
  { type: 'latex', label: 'Formula', hint: 'LaTeX display math' },
  { type: 'csv', label: 'CSV', hint: 'A pasted grid' },
  { type: 'callout', label: 'Callout', hint: 'A highlighted note' },
  { type: 'quote', label: 'Quote', hint: 'A pull quote' },
  { type: 'divider', label: 'Divider', hint: 'A horizontal rule' },
]

function makeBlock(type: string): Block {
  const id = newBlockId()
  switch (type) {
    case 'heading':
      return { id, type: 'heading', level: 2, text: '' }
    case 'list':
      return { id, type: 'list', ordered: false, items: [''] }
    case 'tasks':
      return { id, type: 'tasks', items: [{ text: '', done: false }] }
    case 'table':
      return { id, type: 'table', header: ['Column 1', 'Column 2'], rows: [[{ text: '' }, { text: '' }]] }
    case 'chart':
      return {
        id,
        type: 'chart',
        kind: 'bar',
        title: 'A finding, stated as a sentence',
        data: [
          { label: 'A', value: 12 },
          { label: 'B', value: 24 },
          { label: 'C', value: 18 },
        ],
      }
    case 'diagram':
      return {
        id,
        type: 'diagram',
        kind: 'flow',
        nodes: [
          { id: newBlockId('n'), label: 'Step one' },
          { id: newBlockId('n'), label: 'Step two' },
          { id: newBlockId('n'), label: 'Step three' },
        ],
      }
    case 'latex':
      return { id, type: 'latex', source: 'E = mc^2' }
    case 'csv':
      return { id, type: 'csv', source: 'name,value\nalpha,1\nbeta,2' }
    case 'callout':
      return { id, type: 'callout', tone: 'note', title: 'Note', text: '' }
    case 'quote':
      return { id, type: 'quote', text: '' }
    case 'divider':
      return { id, type: 'divider' }
    default:
      return { id, type: 'text', text: '' }
  }
}

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note'
}

export default function NoteEditorPage() {
  const { id } = useParams({ from: '/(app)/notes/$id' })
  /**
   * Embedded in the chat's side pane? Then the host owns the frame around this
   * page and already shows the title and close button — repeating them here
   * would draw a second header inside the first.
   */
  const [embedded] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('embed') === '1',
  )
  const [note, setNote] = useState<NoteData | null>(null)
  const [doc, setDoc] = useState<NoteDoc>([])
  const [title, setTitle] = useState('')
  const [activeTab, setActiveTab] = useState(0)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [comments, setComments] = useState<CommentRow[]>([])
  const [railOpen, setRailOpen] = useState(false)
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [insertOpen, setInsertOpen] = useState(false)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/notes/${id}`)
      if (res.status === 404) {
        setNotFound(true)
        return
      }
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { note: NoteData }
      const parsed = parseDoc(data.note.doc)
      setNote({ ...data.note, doc: parsed })
      setDoc(parsed)
      setTitle(data.note.title)
      const cr = await fetch(`/api/notes/${id}/comments`)
      if (cr.ok) {
        const cd = (await cr.json()) as { comments: CommentRow[] }
        setComments(cd.comments ?? [])
      }
    } catch {
      toast.error('Could not load this note')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  // Debounced whole-document save.
  useEffect(() => {
    if (!dirtyRef.current || !note) return
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(async () => {
      setSaving(true)
      try {
        const res = await fetch(`/api/notes/${id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ doc, title }),
        })
        if (!res.ok) throw new Error()
        setSavedAt(new Date())
        dirtyRef.current = false
        // Tell the host pane the document moved on, so a sibling view (or a
        // future model-driven refresh) can react. Same-origin only.
        if (window.parent !== window) {
          window.parent.postMessage({ type: 'siora:note-changed', noteId: id }, window.location.origin)
        }
      } catch {
        toast.error('Save failed ΓÇö retrying on next edit')
      } finally {
        setSaving(false)
      }
    }, 900)
    return () => clearTimeout(timerRef.current)
  }, [doc, title, id, note])

  const touch = () => {
    dirtyRef.current = true
  }

  const tab = doc[activeTab]

  const setTab = (updater: (t: NoteTab) => NoteTab) => {
    touch()
    setDoc((d) => d.map((t, i) => (i === activeTab ? updater(t) : t)))
  }

  const updateBlock = (blockId: string, block: Block) => {
    setTab((t) => ({ ...t, blocks: t.blocks.map((b) => (b.id === blockId ? block : b)) }))
  }

  const deleteBlock = (blockId: string) => {
    setTab((t) => ({ ...t, blocks: t.blocks.filter((b) => b.id !== blockId) }))
  }

  const insertBlock = (type: string) => {
    const b = makeBlock(type)
    setTab((t) => ({ ...t, blocks: [...t.blocks, b] }))
    setInsertOpen(false)
  }

  const addTab = () => {
    touch()
    setDoc((d) => [...d, { id: newBlockId('tab'), title: `Tab ${d.length + 1}`, depth: 0, blocks: [] }])
    setActiveTab(doc.length)
  }

  const renameTab = (index: number, next: string) => {
    touch()
    setDoc((d) => d.map((t, i) => (i === index ? { ...t, title: next || t.title } : t)))
  }

  const removeTab = (index: number) => {
    if (doc.length <= 1) return
    touch()
    setDoc((d) => d.filter((_, i) => i !== index))
    setActiveTab(Math.max(0, index - 1))
  }

  const commentCountByBlock = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of comments) {
      if (!c.blockId || c.resolvedAt) continue
      m.set(c.blockId, (m.get(c.blockId) ?? 0) + 1)
    }
    return m
  }, [comments])

  const anchorLabel = useMemo(() => {
    if (!activeBlockId) return null
    for (const t of doc) {
      const b = t.blocks.find((x) => x.id === activeBlockId)
      if (b) return b.type === 'heading' ? `heading "${(b as { text: string }).text.slice(0, 40)}"` : b.type
    }
    return null
  }, [doc, activeBlockId])

  const exportAs = (format: 'md' | 'html' | 'docx' | 'print') => {
    setMenuOpen(false)
    if (format === 'md' || format === 'html') {
      window.open(`/api/notes/${id}/export?format=${format}`, '_blank')
      return
    }
    if (format === 'docx') {
      // Word opens an HTML file with a .doc extension. Zero dependencies, and
      // it keeps the tables and charts that a plain .docx writer would drop.
      const html = document.querySelector('[data-note-body]')?.innerHTML ?? ''
      const blob = new Blob(
        [
          `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1>${html}</body></html>`,
        ],
        { type: 'application/msword' },
      )
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${slugify(title)}.doc`
      a.click()
      URL.revokeObjectURL(a.href)
      return
    }
    window.print()
  }

  const askModel = (body: string) => {
    // A comment is a request. Route it to a new chat turn with the note in scope.
    const text = `On my note "${title}" (/notes/${id}): ${body}`
    try {
      sessionStorage.setItem('siora:notes:pending', text)
    } catch {}
    window.location.href = `/c/new?draft=${encodeURIComponent(text)}`
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <span className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  if (notFound || !note) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-muted-foreground">This note does not exist, or is not yours.</p>
        {embedded ? (
          <p className="text-xs text-muted-foreground/70">Close this pane and ask Siora for a new note.</p>
        ) : (
          <Link to="/chats" className="text-sm font-medium text-primary hover:underline">
            Back to chats
          </Link>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* header */}
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border/40 px-2 md:px-4">
          {!embedded && <MobileSidebarTrigger className="static md:hidden" />}
          {!embedded && (
            <Link
              to="/chats"
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Back to chats"
            >
              <ArrowLeft className="size-4" />
            </Link>
          )}
          <input
            value={title}
            onChange={(e) => {
              touch()
              setTitle(e.target.value)
            }}
            className="min-w-0 flex-1 truncate bg-transparent px-1 text-sm font-medium outline-none"
            placeholder="Untitled"
          />
          <span className="hidden shrink-0 items-center gap-1 text-[11px] text-muted-foreground sm:flex">
            {saving ? 'SavingΓÇª' : savedAt ? <><CheckCircle className="size-3" /> Saved</> : null}
          </span>
          <button
            type="button"
            onClick={() => setRailOpen((o) => !o)}
            className={cn(
              'flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted',
              railOpen ? 'text-primary' : 'text-muted-foreground',
            )}
            title="Comments"
          >
            <ChatCircle className="size-4" />
            <span className="hidden sm:inline">Comment</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              title="More"
            >
              <DotsThree className="size-4" weight="bold" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-9 z-50 w-52 overflow-hidden rounded-lg border border-border/60 bg-popover p-1 shadow-lg">
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Export</p>
                  <button type="button" onClick={() => exportAs('md')} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted">
                    <DownloadSimple className="size-3.5" /> Markdown
                  </button>
                  <button type="button" onClick={() => exportAs('html')} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted">
                    <DownloadSimple className="size-3.5" /> HTML
                  </button>
                  <button type="button" onClick={() => exportAs('docx')} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted">
                    <FileArrowDown className="size-3.5" /> Word (.doc)
                  </button>
                  <button type="button" onClick={() => exportAs('print')} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted">
                    <FileArrowDown className="size-3.5" /> PDF (print)
                  </button>
                  <div className="my-1 h-px bg-border/60" />
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false)
                      if (!confirm('Delete this note? This cannot be undone.')) return
                      await fetch(`/api/notes/${id}`, { method: 'DELETE' })
                      window.location.href = '/notes'
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-red-500 hover:bg-red-500/10"
                  >
                    <Trash className="size-3.5" /> Delete note
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* tab strip */}
        <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border/40 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:px-4">
          {doc.map((t, i) => (
            <div
              key={t.id}
              className={cn(
                'group/tab flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs',
                i === activeTab ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/50',
              )}
              style={{ marginLeft: t.depth ? 14 : 0 }}
            >
              <input
                value={t.title}
                onChange={(e) => renameTab(i, e.target.value)}
                className="w-[max-content] min-w-[3ch] max-w-[140px] bg-transparent outline-none"
                style={{ fieldSizing: 'content' } as React.CSSProperties}
              />
              {doc.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeTab(i)}
                  className="opacity-0 transition-opacity group-hover/tab:opacity-100 text-muted-foreground hover:text-red-500"
                  title="Delete tab"
                >
                  ├ù
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addTab}
            className="ml-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            title="New tab"
          >
            <Plus className="size-3.5" />
          </button>
        </div>

        {/* document */}
        <div className="thin-scrollbar flex-1 overflow-y-auto">
          <article data-note-body className="mx-auto w-full max-w-3xl px-4 pb-40 pt-8 md:px-8 md:pt-12">
            <h1 className="text-[1.9rem] font-semibold leading-tight tracking-tight text-foreground md:text-[2.2rem]">{title || 'Untitled'}</h1>
            {note.byline && <p className="mt-2 text-sm italic text-muted-foreground">{note.byline}</p>}

            {doc.length > 1 && (
              <p className="mt-4 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">{tab?.title}</p>
            )}

            <div className="mt-5 space-y-1">
              {tab?.blocks.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setActiveBlockId(b.id)}
                  className={cn(activeBlockId === b.id && railOpen && 'rounded-md ring-1 ring-primary/20')}
                >
                  <BlockView
                    block={b}
                    onChange={(next) => updateBlock(b.id, next)}
                    onDelete={() => deleteBlock(b.id)}
                    onComment={() => {
                      setActiveBlockId(b.id)
                      setRailOpen(true)
                    }}
                    commentCount={commentCountByBlock.get(b.id) ?? 0}
                  />
                </div>
              ))}
            </div>

            {tab && tab.blocks.length === 0 && (
              <p className="mt-8 text-center text-sm text-muted-foreground">
                This tab is empty. Add a block below, or ask Siora to write it.
              </p>
            )}

            {/* insert */}
            <div className="relative mt-4 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setInsertOpen((o) => !o)}
                className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" /> Add block <CaretDown className="size-3" />
              </button>
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground/50">
                <PencilLine className="size-3" /> editing
              </span>
              {insertOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setInsertOpen(false)} />
                  <div className="absolute bottom-10 left-0 z-50 grid w-64 grid-cols-1 gap-0.5 rounded-lg border border-border/60 bg-popover p-1 shadow-lg">
                    {BLOCK_MENU.map((m) => (
                      <button
                        key={m.type}
                        type="button"
                        onClick={() => insertBlock(m.type)}
                        className="flex items-baseline gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
                      >
                        <span className="text-[13px] font-medium">{m.label}</span>
                        <span className="text-[10px] text-muted-foreground">{m.hint}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </article>
        </div>
      </div>

      {railOpen && (
        <CommentRail
          noteId={id}
          comments={comments}
          activeBlockId={activeBlockId}
          anchorLabel={anchorLabel}
          onPosted={load}
          onClose={() => setRailOpen(false)}
          onAskModel={askModel}
          className="fixed inset-0 z-50 bg-card md:static md:z-auto md:w-80 md:shrink-0"
        />
      )}
    </div>
  )
}
