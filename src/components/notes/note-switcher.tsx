'use client'

/**
 * The note switcher — the library, inside the side pane.
 *
 * There is no `/notes` page. Multiple notes exist, and the place you find them
 * is the pane that already shows one: a dropdown at the top of the document,
 * listing this conversation's notes plus a New note action.
 *
 * Scoped to the thread on purpose: a note belongs to the chat that made it, so
 * the list is the chat's documents, not the whole account's.
 */
import { useCallback, useEffect, useState } from 'react'
import { CaretDown, Check, FileText, Plus, CircleNotch } from '@phosphor-icons/react'
import { useFilePreviewStore } from '#/lib/stores/file-preview'
import { useChatStore } from '#/lib/stores/chat'
import { cn } from '#/lib/utils'

interface NoteRow {
  id: string
  title: string
  updatedAt: string
}

export function NoteSwitcher({ currentId }: { currentId: string }) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<NoteRow[] | null>(null)
  const [creating, setCreating] = useState(false)
  const threadId = useChatStore((s) => s.currentId)
  const openNote = useFilePreviewStore((s) => s.openNote)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/notes${threadId ? `?threadId=${encodeURIComponent(threadId)}` : ''}`)
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { notes: NoteRow[] }
      setNotes(data.notes ?? [])
    } catch {
      setNotes([])
    }
  }, [threadId])

  useEffect(() => {
    if (open && notes === null) void load()
  }, [open, notes, load])

  const create = async () => {
    setCreating(true)
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Untitled', threadId }),
      })
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { note: { id: string; title: string } }
      openNote({ id: data.note.id, title: data.note.title }, threadId ?? null)
      setOpen(false)
      setNotes(null)
    } catch {
      // The menu stays open so the user can retry.
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title="All notes in this chat"
        aria-label="All notes in this chat"
      >
        <CaretDown className="size-3.5" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-8 z-50 w-64 overflow-hidden rounded-lg border border-border/60 bg-popover shadow-lg">
            <div className="max-h-64 overflow-y-auto p-1">
              {notes === null && (
                <div className="flex items-center justify-center py-4">
                  <CircleNotch className="size-4 animate-spin text-muted-foreground" />
                </div>
              )}
              {notes?.length === 0 && (
                <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                  No notes in this chat yet.
                </p>
              )}
              {notes?.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    openNote({ id: n.id, title: n.title }, threadId ?? null)
                    setOpen(false)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted',
                    n.id === currentId && 'bg-muted/60',
                  )}
                >
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{n.title}</span>
                  {n.id === currentId && <Check className="size-3 shrink-0 text-primary" />}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void create()}
              disabled={creating}
              className="flex w-full items-center gap-2 border-t border-border/60 px-2 py-2 text-left text-[13px] font-medium hover:bg-muted disabled:opacity-50"
            >
              {creating ? <CircleNotch className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              New note
            </button>
          </div>
        </>
      )}
    </div>
  )
}
