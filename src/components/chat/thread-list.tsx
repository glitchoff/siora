/**
 * Sidebar thread list.
 *
 * Reads the store's `allThreads` and nothing else, so a streaming response
 * never re-renders the sidebar. Rows warm the message cache on pointer-down
 * so clicking one paints instantly instead of waiting on the network.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  MessageCircleIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '#/components/ui/sidebar'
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
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { prefetchThread, useChatStore } from '#/lib/stores/chat'
import type { ThreadListItem } from '#/lib/chat-api'
import { goToThread } from '#/lib/router'
import { cleanTitle } from '#/lib/clean-title'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { sidebarRowActionClasses } from '#/components/sidebar/row-classes'
import { groupThreads } from '#/lib/group-threads'

export function ThreadList() {
  const threads = useChatStore(s => s.allThreads)
  const loading = useChatStore(s => s.allThreadsLoading)
  const hasMore = useChatStore(s => s.allThreadsHasMore)
  const currentId = useChatStore(s => s.currentId)
  const [deletingThread, setDeletingThread] = useState<ThreadListItem | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const { user, loading: userLoading } = useUser()
  const { isMobile, setOpenMobile } = useSidebar()
  const isAnon = !!user?.anon

  const visibleThreads = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return threads
    return threads.filter((t) => cleanTitle(t.title).toLowerCase().includes(q))
  }, [threads, query])

  useEffect(() => {
    if (user?.id && !user.anon) void useChatStore.getState().fetchAllThreads({ limit: 25 })
  }, [user?.id, user?.anon])

  const loadMore = useCallback(() => {
    const { allThreadsOffset, fetchAllThreads } = useChatStore.getState()
    void fetchAllThreads({ offset: allThreadsOffset, append: true })
  }, [])

  const loadingMoreRef = useRef(false)

  useEffect(() => {
    if (isAnon || !hasMore) return
    const el = sentinelRef.current
    if (!el) return
    const root = document.querySelector<HTMLElement>('[data-sidebar="content"]')
    const io = new IntersectionObserver(
      entries => {
        if (!entries[0]?.isIntersecting || loadingMoreRef.current) return
        const store = useChatStore.getState()
        if (!store.allThreadsHasMore || store.allThreadsLoading) return
        loadingMoreRef.current = true
        void store
          .fetchAllThreads({ limit: 25, offset: store.allThreadsOffset, append: true })
          .finally(() => {
            loadingMoreRef.current = false
          })
      },
      { root, rootMargin: '0px 0px 240px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, isAnon])

  const togglePin = useCallback(async (thread: ThreadListItem) => {
    const ok = await useChatStore.getState().toggleThreadPin(thread.id)
    if (!ok) toast.error(thread.pinned ? 'Failed to unpin' : 'Failed to pin')
  }, [])

  const startRename = useCallback((thread: ThreadListItem) => {
    setRenamingId(thread.id)
    setRenameDraft(thread.title)
  }, [])

  const commitRename = useCallback(
    async (id: string) => {
      const title = renameDraft.trim()
      setRenamingId(null)
      if (!title) return
      const ok = await useChatStore.getState().renameThread(id, title)
      if (ok) toast.success('Chat renamed')
      else toast.error('Failed to rename')
    },
    [renameDraft],
  )

  const handleDelete = useCallback(
    async (id: string) => {
      setDeletingThread(null)
      const deleted = await useChatStore.getState().deleteThread(id)
      if (deleted) {
        toast.success('Chat deleted')
        if (currentId === id) useChatStore.getState().startNewChat()
      } else {
        toast.error('Failed to delete')
      }
    },
    [currentId],
  )

  const openThread = useCallback((thread: ThreadListItem) => {
    void prefetchThread(thread.id)
    // Go through the central router event: navigation-handler pushStates the
    // URL and calls switchToThread so ChatPage renders off the store's view.
    goToThread({ threadId: thread.id, title: thread.title })
    // On mobile the list lives in the sheet — close it once the chat opens.
    if (isMobile) setOpenMobile(false)
  }, [isMobile, setOpenMobile])

  const pinned = visibleThreads.filter(t => t.pinned)
  const recent = visibleThreads.filter(t => !t.pinned)
  const searching = query.trim() !== ''

  // Shared row markup for pinned and recent chats so both sections stay in
  // sync (geometry, hover, active, and the overflow menu).
  const renderThread = (thread: ThreadListItem) => (
    <SidebarMenuItem key={thread.id} className="group/thread relative">
      <SidebarMenuButton
        onClick={() => openThread(thread)}
        isActive={currentId === thread.id}
        className="h-11 gap-2 rounded-lg text-[14px] transition-colors active:bg-sidebar-hover data-active:bg-[var(--lagoon)]/12 data-active:text-foreground md:h-9"
      >
        {renamingId === thread.id ? (
          <input
            autoFocus
            value={renameDraft}
            onChange={e => setRenameDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void commitRename(thread.id)
              if (e.key === 'Escape') setRenamingId(null)
            }}
            onBlur={() => void commitRename(thread.id)}
            onClick={e => e.stopPropagation()}
            className="h-full min-w-0 flex-1 rounded-md bg-background px-1.5 text-[14px] outline-none ring-1 ring-border"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate">{cleanTitle(thread.title)}</span>
        )}
      </SidebarMenuButton>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={`Options for ${thread.title}`}
              className={`absolute top-1/2 right-1 z-10 -translate-y-1/2 opacity-0 transition-opacity group-hover/thread:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 data-[popup-open]:opacity-100 ${sidebarRowActionClasses}`}
            >
              <MoreHorizontalIcon size={15} />
            </button>
          }
        />
        <DropdownMenuContent side="right" align="start">
          <DropdownMenuItem onClick={() => void togglePin(thread)}>
            {thread.pinned ? <PinOffIcon size={14} /> : <PinIcon size={14} />}
            {thread.pinned ? 'Unpin' : 'Pin'}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => startRename(thread)}>
            <PencilIcon size={14} />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setDeletingThread(thread)}
            className="text-destructive focus:text-destructive"
          >
            <Trash2Icon size={14} />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  )

  if (loading && threads.length === 0) {
    return (
      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupContent>
          <div className="flex flex-col gap-1 px-2">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-8 w-full rounded-lg" />
            ))}
          </div>
        </SidebarGroupContent>
      </SidebarGroup>
    )
  }

  if (threads.length === 0 && !isAnon) {
    return (
      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupContent>
          <div className="px-2 py-6 text-center">
            <p className="text-[13px] text-muted-foreground">No chats yet</p>
            <p className="mt-1 text-[11px] text-muted-foreground/60">
              Start a new conversation
            </p>
          </div>
        </SidebarGroupContent>
      </SidebarGroup>
    )
  }

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupContent>
        {!searching && pinned.length > 0 && (
          <div className="px-2 pb-1 pt-1">
            <div className="flex min-w-0 items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <PinIcon size={15} />
              <span className="truncate">Pinned</span>
            </div>
          </div>
        )}
        {!searching && pinned.length > 0 && (
          <SidebarMenu className="mb-1">{pinned.map(renderThread)}</SidebarMenu>
        )}

        <div className="px-2 pb-1 pt-1">
          <div className="flex items-center justify-between gap-1">
            <div className="flex min-w-0 items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <MessageCircleIcon size={15} />
              <span className="truncate">Chats</span>
            </div>
            {!isAnon && (
              <button
                type="button"
                onClick={() => {
                  setShowSearch(prev => {
                    if (prev) {
                      setQuery('')
                      searchInputRef.current?.blur()
                    } else {
                      queueMicrotask(() => searchInputRef.current?.focus())
                    }
                    return !prev
                  })
                }}
                aria-label="Search chats"
                title="Search chats"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-sidebar-hover hover:text-foreground aria-[data-on]:bg-sidebar-hover aria-[data-on]:text-foreground"
                data-on={showSearch || undefined}
              >
                <SearchIcon size={14} />
              </button>
            )}
          </div>
        </div>
        {showSearch && !isAnon && (
          <div className="px-2 pb-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-sidebar-accent/40 px-2 py-1.5">
              <SearchIcon size={13} className="shrink-0 text-muted-foreground" />
              <input
                ref={searchInputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search chats..."
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
                onKeyDown={e => {
                  if (e.key === 'Escape') {
                    setQuery('')
                    setShowSearch(false)
                  }
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Clear search"
                  className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <XIcon size={13} />
                </button>
              )}
            </div>
          </div>
        )}
        <SidebarMenu>
          {isAnon && !userLoading ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => useAuthModal.getState().open()}
                tooltip="Sign in"
                className="h-auto gap-2 px-2 py-2"
              >
                <MessageCircleIcon size={15} className="shrink-0 text-primary" />
                <span className="truncate text-[13px] font-medium text-primary">
                  Sign in to view recent chats
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : searching ? (
            groupThreads(visibleThreads).length === 0 ? (
              <SidebarMenuItem>
                <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                  No matching chats
                </div>
              </SidebarMenuItem>
            ) : (
              groupThreads(visibleThreads).map(group => (
                <Fragment key={group.label}>
                  <SidebarMenuItem className="pointer-events-none">
                    <div className="px-2 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                      {group.label}
                    </div>
                  </SidebarMenuItem>
                  {group.items.map(renderThread)}
                </Fragment>
              ))
            )
          ) : (
            groupThreads(recent).map(group => (
              <Fragment key={group.label}>
                <SidebarMenuItem className="pointer-events-none">
                  <div className="px-2 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                    {group.label}
                  </div>
                </SidebarMenuItem>
                {group.items.map(renderThread)}
              </Fragment>
            ))
          )}
          {hasMore && !isAnon ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={loadMore}
                className="h-8 text-[13px] text-muted-foreground"
              >
                Load more
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          {hasMore && !isAnon && <div ref={sentinelRef} aria-hidden className="h-px" />}
        </SidebarMenu>
      </SidebarGroupContent>
      <Dialog open={deletingThread !== null} onOpenChange={open => { if (!open) setDeletingThread(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete chat?</DialogTitle>
            <DialogDescription>
              &ldquo;{deletingThread?.title}&rdquo; will be permanently deleted. This can&rsquo;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button variant="destructive" onClick={() => deletingThread && void handleDelete(deletingThread.id)}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarGroup>
  )
}
