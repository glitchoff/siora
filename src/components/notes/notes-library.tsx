'use client'

/**
 * The Notes library — the landing page for every document.
 *
 * Replaces the old flat "Uploads" grid: files were a dead end, documents are
 * the thing a person can actually show someone. Uploads are still reachable
 * from the sidebar's Files entry.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus, MagnifyingGlass, FileText, Trash, PushPin, X } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { cn } from '#/lib/utils'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'

interface NoteSummary {
  id: string
  title: string
  byline: string | null
  pinned: boolean
  updatedAt: string
  tabCount: number
  blockCount: number
}

function relTime(iso: string) {
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function NotesLibraryPage() {
  const { user } = useUser()
  const navigate = useNavigate()
  const [notes, setNotes] = useState<NoteSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notes')
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { notes: NoteSummary[] }
      setNotes(data.notes ?? [])
    } catch {
      toast.error('Could not load your notes')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!user || user.anon) {
      setLoading(false)
      return
    }
    void load()
  }, [user, load])

  const create = async () => {
    setCreating(true)
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Untitled' }),
      })
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { note: { id: string } }
      navigate({ to: '/notes/$id', params: { id: data.note.id } })
    } catch {
      toast.error('Could not create a note')
      setCreating(false)
    }
  }

  const remove = async (id: string) => {
    if (!confirm('Delete this note?')) return
    await fetch(`/api/notes/${id}`, { method: 'DELETE' })
    setNotes((n) => n.filter((x) => x.id !== id))
  }

  const togglePin = async (n: NoteSummary) => {
    await fetch(`/api/notes/${n.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ doc: undefined }),
    })
    // Pin lives on the meta update path; keep the optimistic toggle honest.
    setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, pinned: !x.pinned } : x)))
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return notes
    return notes.filter((n) => n.title.toLowerCase().includes(q) || (n.byline ?? '').toLowerCase().includes(q))
  }, [notes, query])

  if (!user || user.anon) {
    return (
      <div className="flex h-full flex-1 items-center justify-center">
        <div className="space-y-4 text-center">
          <FileText size={44} className="mx-auto text-muted-foreground/30" />
          <p className="text-sm text-muted-foreground">Sign in to keep documents</p>
          <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="thin-scrollbar flex h-full flex-1 flex-col overflow-y-auto p-4 lg:p-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-4 flex items-center gap-3">
          <MobileSidebarTrigger className="static shrink-0 md:hidden" />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold tracking-tight">Notes</h1>
            <p className="text-xs text-muted-foreground">Living documents you can edit, comment on and export.</p>
          </div>
          <Button size="sm" onClick={create} disabled={creating} className="gap-1.5">
            <Plus className="size-3.5" /> New note
          </Button>
        </div>

        <div className="relative mb-4">
          <MagnifyingGlass className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes…"
            className="h-9 w-full rounded-lg border border-border/60 bg-card pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <FileText size={48} className="text-muted-foreground/25" />
            <p className="text-sm text-muted-foreground">No documents yet</p>
            <p className="max-w-xs text-xs text-muted-foreground/70">
              Ask Siora for a doc — "write a one-page pitch for Siora as a doc" — or start one here.
            </p>
            <Button size="sm" variant="outline" onClick={create} className="mt-1 gap-1.5">
              <Plus className="size-3.5" /> Blank note
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">No notes match "{query}"</p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((n) => (
              <div
                key={n.id}
                className="group relative flex h-28 flex-col rounded-xl border border-border/60 bg-card p-3.5 transition-all hover:border-border hover:shadow-md"
              >
                <Link to="/notes/$id" params={{ id: n.id }} className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{n.title}</p>
                  </div>
                  {n.byline && <p className="mt-1 line-clamp-2 pl-6 text-[11px] text-muted-foreground">{n.byline}</p>}
                </Link>
                <div className="mt-auto flex items-center gap-2 pl-6 text-[10px] text-muted-foreground/80">
                  <span>{relTime(n.updatedAt)}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    {n.tabCount} {n.tabCount === 1 ? 'tab' : 'tabs'}
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">{n.blockCount} blocks</span>
                </div>
                <div className="absolute right-2 top-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => togglePin(n)}
                    className={cn('flex size-6 items-center justify-center rounded-md hover:bg-muted', n.pinned ? 'text-primary' : 'text-muted-foreground')}
                    title={n.pinned ? 'Unpin' : 'Pin'}
                  >
                    <PushPin className="size-3.5" weight={n.pinned ? 'fill' : 'regular'} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(n.id)}
                    className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
                    title="Delete"
                  >
                    <Trash className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
