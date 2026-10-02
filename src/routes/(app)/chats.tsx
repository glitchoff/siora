import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { MessagesSquareIcon, PinIcon, PinOffIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Skeleton } from '#/components/ui/skeleton'
import { useChatStore } from '#/lib/stores/chat'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useUser } from '#/lib/use-user'
import { cleanTitle } from '#/lib/clean-title'
import { groupThreads, type ThreadGroup } from '#/lib/group-threads'
import type { ThreadListItem } from '#/lib/chat-api'

export const Route = createFileRoute('/(app)/chats')({
  component: ChatsPage,
})

function ChatsPage() {
  const navigate = useNavigate()
  const { user, loading } = useUser()
  const threads = useChatStore(s => s.allThreads)
  const loadingInitial = useChatStore(s => s.allThreadsLoading)
  const hasMore = useChatStore(s => s.allThreadsHasMore)
  const [query, setQuery] = useState('')
  const [pinnedOnly, setPinnedOnly] = useState(false)
  const [deleting, setDeleting] = useState<ThreadListItem | null>(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const isAnon = !!user?.anon

  useEffect(() => {
    if (user?.id && !user.anon) void useChatStore.getState().fetchAllThreads({ limit: 25 })
  }, [user?.id, user?.anon])

  const loadingMoreRef = useRef(false)
  useEffect(() => {
    if (isAnon || !hasMore) return
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      entries => {
        if (!entries[0]?.isIntersecting || loadingMoreRef.current) return
        const store = useChatStore.getState()
        if (!store.allThreadsHasMore || store.allThreadsLoading) return
        loadingMoreRef.current = true
        void store
          .fetchAllThreads({ limit: 25, offset: store.allThreadsOffset, append: true })
          .finally(() => { loadingMoreRef.current = false })
      },
      { rootMargin: '0px 0px 300px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, isAnon])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = threads
    if (pinnedOnly) list = list.filter(t => t.pinned)
    if (q) list = list.filter(t => cleanTitle(t.title).toLowerCase().includes(q))
    return list
  }, [threads, query, pinnedOnly])

  const groups = useMemo(() => groupThreads(visible), [visible])

  const openThread = useCallback((thread: ThreadListItem) => {
    void navigate({ to: '/c/$id', params: { id: thread.id } })
  }, [navigate])

  const togglePin = useCallback(async (thread: ThreadListItem) => {
    const ok = await useChatStore.getState().toggleThreadPin(thread.id)
    if (!ok) toast.error(thread.pinned ? 'Failed to unpin' : 'Failed to pin')
  }, [])

  const handleDelete = useCallback(async () => {
    if (!deleting) return
    setDeletingBusy(true)
    const ok = await useChatStore.getState().deleteThread(deleting.id)
    setDeletingBusy(false)
    setDeleting(null)
    if (ok) toast.success('Chat deleted')
    else toast.error('Failed to delete')
  }, [deleting])

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
        <Skeleton className="h-8 w-40" />
        <div className="mt-6 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  if (isAnon) {
    return (
      <div className="flex h-full flex-1 items-center justify-center">
        <div className="space-y-4 text-center">
          <p className="text-sm text-foreground/85">Sign in to view your chat history</p>
          <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
      <div className="mb-6 flex items-center gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Chats</h1>
          <p className="text-sm text-muted-foreground">
            {threads.length} {threads.length === 1 ? 'chat' : 'chats'}{hasMore ? ' loaded' : ''}
          </p>
        </div>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search chats..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-48 pl-8 lg:w-64"
          />
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPinnedOnly(v => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            pinnedOnly
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border text-foreground/80 hover:text-foreground'
          }`}
        >
          <PinIcon className="size-3" />
          Pinned
        </button>
      </div>

      {loadingInitial ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <MessagesSquareIcon className="size-12 text-muted-foreground/30" />
          <p className="text-sm text-foreground/85">
            {threads.length === 0 ? 'No chats yet' : 'No chats match your filters'}
          </p>
          {threads.length === 0 && (
            <Button onClick={() => void navigate({ to: '/c/$id', params: { id: 'new' } })}>
              Start your first chat
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {groups.map(group => (
            <Group key={group.label} label={group.label} items={group.items}
              onOpen={openThread} onTogglePin={togglePin} onDelete={setDeleting}
            />
          ))}
          <div ref={sentinelRef} className="h-4" />
          {hasMore && (
            <div className="flex items-center justify-center py-4">
              <span className="animate-pulse text-sm text-muted-foreground">Loading more...</span>
            </div>
          )}
          {!hasMore && threads.length > 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">All chats loaded</p>
          )}
        </div>
      )}

      <Dialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete chat?</DialogTitle>
            <DialogDescription>
              &ldquo;{deleting ? cleanTitle(deleting.title) : ''}&rdquo; will be permanently deleted. This can&rsquo;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button variant="destructive" disabled={deletingBusy} onClick={() => void handleDelete()}>
              {deletingBusy ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Group({
  label,
  items,
  onOpen,
  onTogglePin,
  onDelete,
}: {
  label: ThreadGroup
  items: ThreadListItem[]
  onOpen: (t: ThreadListItem) => void
  onTogglePin: (t: ThreadListItem) => Promise<void> | void
  onDelete: (t: ThreadListItem) => void
}) {
  return (
    <div>
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </h2>
      <div className="space-y-1">
        {items.map(thread => (
          <div key={thread.id} className="group relative">
            <button
              type="button"
              onClick={() => onOpen(thread)}
              className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 pr-24 text-left text-sm transition-colors ${
                thread.pinned ? 'text-foreground' : 'text-foreground/90'
              } hover:bg-sidebar-hover`}
            >
              {thread.pinned && <PinIcon className="size-3 shrink-0 fill-current text-primary" />}
              <span className="truncate">{cleanTitle(thread.title) || 'Untitled Chat'}</span>
              <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                {new Date(thread.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </button>
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                title={thread.pinned ? 'Unpin' : 'Pin'}
                onClick={() => void onTogglePin(thread)}
                className="flex size-7 items-center justify-center rounded-lg text-muted-foreground/40 transition-colors hover:bg-sidebar-hover hover:text-foreground"
              >
                {thread.pinned
                  ? <PinOffIcon className="size-3.5" />
                  : <PinIcon className="size-3.5" />}
              </button>
              <button
                type="button"
                title="Delete chat"
                onClick={() => onDelete(thread)}
                className="flex size-7 items-center justify-center rounded-lg text-muted-foreground/40 transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2Icon className="size-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}