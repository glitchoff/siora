'use client'

/**
 * The note library, shown in the side pane when the pane is open with nothing
 * loaded.
 *
 * Notes are scoped to the conversation, so this lists the current thread's
 * documents. It exists because a note was otherwise only reachable from a tool
 * card in the transcript — if the card had scrolled away, the document was
 * unreachable, which is not a library.
 */
import { useCallback, useEffect, useState } from 'react'
import { CircleNotch, FileText, Plus } from '@phosphor-icons/react'
import { useFilePreviewStore } from '#/lib/stores/file-preview'
import { useChatStore } from '#/lib/stores/chat'

interface NoteRow {
  id: string
  title: string
  updatedAt: string
}

function when(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  if (days < 30) return `${days}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function NoteLibrary() {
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
    void load()
  }, [load])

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
    } catch {
      // Stay on the list so the user can retry.
    } finally {
      setCreating(false)
    }
  }

  if (notes === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <CircleNotch className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <FileText className="size-5 text-muted-foreground" />
            <p className="text-[13px] text-muted-foreground">No notes in this chat yet.</p>
            <p className="text-[11px] text-muted-foreground/70">
              Ask Siora for a memo, plan or spec and it will open here.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {notes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => openNote({ id: n.id, title: n.title }, threadId ?? null)}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted"
                >
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-foreground">{n.title}</span>
                    <span className="block text-[11px] text-muted-foreground">{when(n.updatedAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => void create()}
        disabled={creating}
        className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
      >
        {creating ? <CircleNotch className="size-4 animate-spin" /> : <Plus className="size-4" />}
        New note
      </button>
    </div>
  )
}
