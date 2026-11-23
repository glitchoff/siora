'use client'

/**
 * Note tool cards.
 *
 * A note the model creates must be visible and openable from the chat — the
 * whole point is that the user sees the document appear. These render the
 * created/updated note as a card that opens the **side preview pane**, the same
 * one files use, so there is one place a document shows up rather than two.
 */
import { FileText, CircleNotch, ArrowSquareOut, ListBullets, PencilLine } from '@phosphor-icons/react'
import { registerToolRenderer, type ToolPartData } from '#/lib/ai/tool-registry'
import { useFilePreviewStore } from '#/lib/stores/file-preview'
import { useChatStore } from '#/lib/stores/chat'
import { cn } from '#/lib/utils'

function out(part: ToolPartData): Record<string, unknown> | null {
  const o = (part as { output?: unknown }).output
  return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
}

function isLoading(part: ToolPartData): boolean {
  const state = (part as { state?: string }).state
  return state === 'input-available' || state === 'input-streaming'
}

function NoteCard({
  noteId,
  title,
  subtitle,
  loading,
  label,
  detail,
}: {
  noteId?: string
  title: string
  subtitle?: string
  loading?: boolean
  label: string
  detail?: string
}) {
  const toggleNote = useFilePreviewStore((s) => s.toggleNote)
  const currentId = useChatStore((s) => s.currentId)
  const isOpen = useFilePreviewStore((s) => s.open && s.note?.id === noteId)

  return (
    <div
      className={cn(
        'not-prose my-3 flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors',
        isOpen ? 'border-primary/50' : 'border-border/60 hover:border-border',
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {loading ? <CircleNotch className="size-4 animate-spin" /> : <FileText className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <p className="truncate text-[11px] text-muted-foreground">
          {label}
          {subtitle ? ` · ${subtitle}` : ''}
        </p>
        {detail && <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">{detail}</p>}
      </div>
      {noteId && (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => toggleNote({ id: noteId, title }, currentId ?? null)}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            title={isOpen ? 'Close preview' : 'Open in the side pane'}
          >
            {isOpen ? 'Close' : 'Open'}
          </button>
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
      )}
    </div>
  )
}

function NoteListRow({ id, title }: { id: string; title: string }) {
  const toggleNote = useFilePreviewStore((s) => s.toggleNote)
  const currentId = useChatStore((s) => s.currentId)
  return (
    <button
      type="button"
      onClick={() => toggleNote({ id, title }, currentId ?? null)}
      className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[13px] hover:bg-muted"
    >
      <FileText className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">{title}</span>
    </button>
  )
}

registerToolRenderer('notes_create', ({ part }) => {
  const o = out(part)
  const input = (part as { input?: { title?: string; headings?: string[] } }).input
  const noteId = o?.noteId as string | undefined
  const title = (o?.title as string) ?? input?.title ?? 'New note'
  const loading = isLoading(part) || (!noteId && !o?.error)
  const headings = input?.headings?.length

  if (o && o.ok === false) {
    return (
      <NoteCard
        title={title}
        label="Could not create the note"
        detail={String(o.error ?? '')}
      />
    )
  }

  return (
    <NoteCard
      noteId={noteId}
      title={title}
      label={loading ? 'Writing a document…' : 'Document created'}
      subtitle={headings ? `${headings} sections` : undefined}
      loading={loading}
    />
  )
})

registerToolRenderer('notes_patch', ({ part }) => {
  const o = out(part)
  const changed = (o?.changed as string[] | undefined) ?? []
  const noteId = (part as { input?: { noteId?: string } }).input?.noteId
  if (!o) return null
  if (o.ok === false) {
    return <NoteCard noteId={noteId} title="Edit failed" label="Could not update the note" detail={String(o.error ?? '')} />
  }
  return (
    <NoteCard
      noteId={noteId}
      title="Note updated"
      label={`${changed.length} ${changed.length === 1 ? 'change' : 'changes'}`}
      detail={changed.slice(0, 2).join(' · ')}
    />
  )
})

registerToolRenderer('notes_append', ({ part }) => {
  const o = out(part)
  const noteId = (part as { input?: { noteId?: string } }).input?.noteId
  if (!o || o.ok === false) return null
  return <NoteCard noteId={noteId} title="Section added" label="Document grew" detail={(o.changed as string[])?.[0]} />
})

registerToolRenderer('notes_list', ({ part }) => {
  const o = out(part)
  const notes = (o?.notes as { id: string; title: string }[] | undefined) ?? []
  const bodyHits = (o?.matchesInBody as { id: string; title: string }[] | undefined) ?? []
  if (!o || (notes.length === 0 && bodyHits.length === 0)) return null
  return (
    <div className="not-prose my-3 rounded-xl border border-border/60 bg-card p-2">
      <p className="flex items-center gap-1.5 px-1 pb-1.5 text-[11px] font-medium text-muted-foreground">
        <ListBullets className="size-3.5" /> {notes.length + bodyHits.length} notes
      </p>
      <div className="space-y-0.5">
        {[...notes, ...bodyHits].slice(0, 6).map((n) => (
          <NoteListRow key={n.id} id={n.id} title={n.title} />
        ))}
      </div>
    </div>
  )
})

registerToolRenderer('notes_comment', ({ part }) => {
  const o = out(part)
  if (!o || o.ok === false) return null
  return (
    <div className="not-prose my-2 flex items-center gap-2 text-[12px] text-muted-foreground">
      <PencilLine className="size-3.5" /> Commented on the note
    </div>
  )
})


