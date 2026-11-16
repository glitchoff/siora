import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  MessagesSquareIcon,
  MoreHorizontalIcon,
  PinIcon,
  PinOffIcon,
  SearchIcon,
  Trash2Icon,
} from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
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
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/chats')({
  head: () => noindexHead('/chats', 'Chats - Siora'),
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
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Chats</h1>
          <p className="text-sm text-muted-foreground">
            {threads.length} {threads.length === 1 ? 'chat' : 'chats'}{hasMore ? ' loaded' : ''}
          </p>
        </div>
        <div className="relative w-full sm:w-48 lg:w-64">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search chats..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full pl-8"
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
          <div key={thread.id} className="group/row relative">
            <button
              type="button"
              onClick={() => onOpen(thread)}
              className={`flex w-full items-center gap-3 rounded-xl py-2.5 pl-4 pr-14 text-left text-sm transition-colors md:pr-12 ${
                thread.pinned ? 'text-foreground' : 'text-foreground/90'
              } hover:bg-sidebar-hover`}
            >
              {thread.pinned && <PinIcon className="size-3 shrink-0 fill-current text-primary" />}
              <span className="min-w-0 flex-1 truncate">{cleanTitle(thread.title) || 'Untitled Chat'}</span>
              {/* Grouping already conveys recency, and a touch target can never
                  be hovered — the date is desktop-only decoration. */}
              <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                {new Date(thread.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </button>
            {/* Hover-revealed on pointer devices, always visible on touch, where
                there is no hover to reveal it and the actions would otherwise
                be unreachable. */}
            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center opacity-100 transition-opacity md:right-2 md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-within/row:opacity-100">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`Options for ${thread.title}`}
                      className="flex size-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-sidebar-hover hover:text-foreground md:size-7"
                    >
                      <MoreHorizontalIcon className="size-4 md:size-3.5" />
                    </button>
                  }
                />
                {/* Overrides the shared `w-(--anchor-width)` so the menu sizes to
                    its content and can clear the larger touch trigger. */}
                <DropdownMenuContent
                  side="left"
                  align="start"
                  className="w-44 p-1.5 [--anchor-width:11rem]"
                >
                  <DropdownMenuItem
                    onClick={() => void onTogglePin(thread)}
                    className="gap-2.5 px-2.5 py-2.5 text-[15px] [&_svg]:size-4"
                  >
                    {thread.pinned ? <PinOffIcon /> : <PinIcon />}
                    {thread.pinned ? 'Unpin' : 'Pin'}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onDelete(thread)}
                    className="gap-2.5 px-2.5 py-2.5 text-[15px] text-destructive focus:text-destructive [&_svg]:size-4"
                  >
                    <Trash2Icon />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}