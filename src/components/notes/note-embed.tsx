'use client'

/**
 * A note rendered inside the side preview pane.
 *
 * Read-only, because the pane is narrow and the full editor is one click away.
 * It reuses `BlockView` so what you see here is the same renderer the document
 * page uses — a second renderer would drift the first time a block type
 * changed.
 */
import { useEffect, useState } from 'react'
import { ArrowSquareOut, CircleNotch } from '@phosphor-icons/react'
import type { NoteDoc } from '#/lib/notes/blocks'
import { parseDoc } from '#/lib/notes/blocks'
import { BlockView } from './block-view'

interface NoteData {
  id: string
  title: string
  byline: string | null
  doc: NoteDoc
}

export function NoteEmbed({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<NoteData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState(0)

  useEffect(() => {
    let cancelled = false
    setNote(null)
    setError(null)
    setTab(0)
    fetch(`/api/notes/${noteId}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? 'This note no longer exists.' : 'Could not load the note.')
        return (await r.json()) as { note: NoteData }
      })
      .then((d) => {
        if (!cancelled) setNote({ ...d.note, doc: parseDoc(d.note.doc) })
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [noteId])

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

  const active = note.doc[tab]

  return (
    <div className="thin-scrollbar h-full overflow-y-auto">
      <article className="mx-auto w-full max-w-2xl px-4 py-6 md:px-6">
        <h1 className="text-xl font-semibold leading-tight tracking-tight">{note.title}</h1>
        {note.byline && <p className="mt-1.5 text-xs italic text-muted-foreground">{note.byline}</p>}

        {note.doc.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1 border-b border-border/40 pb-2">
            {note.doc.map((t, i) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(i)}
                className={
                  i === tab
                    ? 'rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground'
                    : 'rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted/50'
                }
              >
                {t.title}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 space-y-1">
          {active?.blocks.map((b) => (
            <BlockView
              key={b.id}
              block={b}
              readOnly
              onChange={() => {}}
              onDelete={() => {}}
              onComment={() => {}}
            />
          ))}
        </div>

        <a
          href={`/notes/${note.id}`}
          className="mt-8 flex items-center justify-center gap-1.5 rounded-lg border border-border/60 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowSquareOut className="size-3.5" /> Open in the editor to edit
        </a>
      </article>
    </div>
  )
}

