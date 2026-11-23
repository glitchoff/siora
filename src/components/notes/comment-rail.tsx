'use client'

/**
 * The comment rail.
 *
 * Mirrors Claude Docs: select a block, write a comment, and a **"Send to
 * Siora"** checkbox (on by default, remembered per note) posts it as a request
 * the model acts on. The `@Siora` mention is the explicit form of the same
 * thing, so typing it turns the checkbox on.
 */
import { useEffect, useRef, useState } from 'react'
import { ChatCircle, Check, X, PaperPlaneRight, At } from '@phosphor-icons/react'
import { cn } from '#/lib/utils'

export interface CommentRow {
  id: string
  blockId: string | null
  anchorText: string | null
  author: string
  body: string
  sentToModel: boolean
  resolvedAt: string | null
  createdAt: string
}

export function CommentRail({
  noteId,
  comments,
  activeBlockId,
  anchorLabel,
  onPosted,
  onClose,
  onAskModel,
  className,
}: {
  noteId: string
  comments: CommentRow[]
  activeBlockId: string | null
  anchorLabel?: string | null
  onPosted: () => void
  onClose?: () => void
  /** Called with the comment body when "Send to Siora" is ticked. */
  onAskModel: (body: string) => void
  className?: string
}) {
  const [draft, setDraft] = useState('')
  const [sendToModel, setSendToModel] = useState(true)
  const [posting, setPosting] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try {
      const stored = localStorage.getItem(`siora:notes:send:${noteId}`)
      if (stored != null) setSendToModel(stored === '1')
    } catch {}
  }, [noteId])

  useEffect(() => {
    if (activeBlockId) inputRef.current?.focus()
  }, [activeBlockId])

  const toggleSend = (v: boolean) => {
    setSendToModel(v)
    try {
      localStorage.setItem(`siora:notes:send:${noteId}`, v ? '1' : '0')
    } catch {}
  }

  const post = async () => {
    const body = draft.trim()
    if (!body || posting) return
    setPosting(true)
    try {
      const res = await fetch(`/api/notes/${noteId}/comments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body, blockId: activeBlockId, anchorText: anchorLabel }),
      })
      if (!res.ok) throw new Error()
      setDraft('')
      onPosted()
      if (sendToModel || /@(siora|claude)/i.test(body)) onAskModel(body)
    } catch {
      // keep the draft; the user can retry
    } finally {
      setPosting(false)
    }
  }

  const open = comments.filter((c) => !c.resolvedAt)

  return (
    <aside className={cn('flex w-full flex-col border-l border-border/40 bg-card/40', className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/40 px-3">
        <ChatCircle className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">Comments</span>
        <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{open.length}</span>
        {onClose && (
          <button type="button" onClick={onClose} className="ml-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted" title="Close">
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="thin-scrollbar flex-1 space-y-2 overflow-y-auto p-3">
        {open.length === 0 && (
          <p className="py-8 text-center text-xs text-muted-foreground">
            No comments yet. Hover a block and click the speech bubble, or mention <span className="font-medium text-foreground">@Siora</span> to ask for an edit.
          </p>
        )}
        {open.map((c) => (
          <div key={c.id} className={cn('rounded-lg border p-2.5', c.author === 'assistant' ? 'border-primary/25 bg-primary/5' : 'border-border/60 bg-background')}>
            <div className="mb-1 flex items-center gap-1.5">
              <span className={cn('text-[11px] font-semibold', c.author === 'assistant' ? 'text-primary' : 'text-foreground')}>
                {c.author === 'assistant' ? 'Siora' : 'You'}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {new Date(c.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await fetch(`/api/notes/${noteId}/comments`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ commentId: c.id }),
                  })
                  onPosted()
                }}
                className="ml-auto flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Resolve"
              >
                <Check className="size-3" />
              </button>
            </div>
            {c.anchorText && (
              <p className="mb-1 truncate border-l-2 border-border pl-1.5 text-[10px] italic text-muted-foreground">{c.anchorText}</p>
            )}
            <p className="whitespace-pre-wrap text-[13px] leading-5 text-foreground/90">{c.body}</p>
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-border/40 p-2">
        {activeBlockId && (
          <p className="mb-1 truncate px-1 text-[10px] text-muted-foreground">On: {anchorLabel || 'selected block'}</p>
        )}
        <div className="rounded-lg border border-border/60 bg-background focus-within:ring-2 focus-within:ring-ring/20">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (/@(siora|claude)/i.test(e.target.value)) toggleSend(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void post()
              }
            }}
            rows={2}
            placeholder="Comment… use @Siora to ask for an edit"
            className="w-full resize-none bg-transparent px-2.5 py-2 text-[13px] outline-none placeholder:text-muted-foreground/60"
          />
          <div className="flex items-center gap-1.5 border-t border-border/40 px-2 py-1.5">
            <button
              type="button"
              onClick={() => {
                setDraft((d) => (d.includes('@Siora') ? d : `@Siora ${d}`))
                toggleSend(true)
                inputRef.current?.focus()
              }}
              className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <At className="size-3" /> Siora
            </button>
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={sendToModel}
                onChange={(e) => toggleSend(e.target.checked)}
                className="size-3 accent-[var(--lagoon-deep,#4f46e5)]"
              />
              Send to Siora
            </label>
            <button
              type="button"
              onClick={() => void post()}
              disabled={!draft.trim() || posting}
              className="flex size-7 items-center justify-center rounded-md bg-primary text-white disabled:opacity-40"
              title="Post"
            >
              <PaperPlaneRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}
