/**
 * Sidebar thread list.
 *
 * Reads the store's `allThreads` and nothing else, so a streaming response
 * never re-renders the sidebar. Rows warm the message cache on pointer-down
 * so clicking one paints instantly instead of waiting on the network.
 */
import { useCallback, useEffect, useState } from 'react'
import { MessageCircleIcon, MoreHorizontalIcon, Trash2Icon } from 'lucide-react'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '#/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Skeleton } from '#/components/ui/skeleton'
import { prefetchThread, useChatStore } from '#/lib/stores/chat'
import type { ThreadListItem } from '#/lib/chat-api'
import { goToThread } from '#/lib/router'

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function ThreadList() {
  const threads = useChatStore(s => s.allThreads)
  const loading = useChatStore(s => s.allThreadsLoading)
  const hasMore = useChatStore(s => s.allThreadsHasMore)
  const currentId = useChatStore(s => s.currentId)
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)

  useEffect(() => {
    void useChatStore.getState().fetchAllThreads()
  }, [])

  const loadMore = useCallback(() => {
    const { allThreadsOffset, fetchAllThreads } = useChatStore.getState()
    void fetchAllThreads({ offset: allThreadsOffset, append: true })
  }, [])

  const handleDelete = useCallback(
    async (id: string) => {
      setConfirmingDelete(null)
      const deleted = await useChatStore.getState().deleteThread(id)
      if (deleted && currentId === id) {
        useChatStore.getState().startNewChat()
      }
    },
    [currentId],
  )

  const openThread = useCallback((thread: ThreadListItem) => {
    void prefetchThread(thread.id)
    // Go through the central router event: navigation-handler pushStates the
    // URL and calls switchToThread so ChatPage renders off the store's view.
    goToThread({ threadId: thread.id, title: thread.title })
  }, [])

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

  if (threads.length === 0) {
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
        <div className="px-2 pb-1 pt-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <MessageCircleIcon size={15} />
            <span>Chats</span>
          </div>
        </div>
        <SidebarMenu>
          {threads.map(thread => (
            <SidebarMenuItem key={thread.id} className="group/thread relative">
              <SidebarMenuButton
                onClick={() => openThread(thread)}
                isActive={currentId === thread.id}
                className="h-9 gap-2 rounded-lg text-[14px] data-active:bg-[var(--lagoon)]/10 data-active:text-foreground"
              >
                <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground/70">
                  {relativeTime(thread.updatedAt)}
                </span>
              </SidebarMenuButton>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`Options for ${thread.title}`}
                      className="absolute top-1/2 right-1 z-10 -translate-y-1/2 rounded-md p-1 opacity-0 transition-opacity group-hover/thread:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 data-[popup-open]:opacity-100 hover:bg-sidebar-accent focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <MoreHorizontalIcon size={15} />
                    </button>
                  }
                />
                <DropdownMenuContent side="right" align="start">
                  {confirmingDelete === thread.id ? (
                    <DropdownMenuItem
                      onSelect={event => {
                        event.preventDefault()
                        void handleDelete(thread.id)
                      }}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2Icon size={14} />
                      Confirm delete
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      onSelect={() => setConfirmingDelete(thread.id)}
                    >
                      <Trash2Icon size={14} />
                      Delete
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          ))}
          {hasMore ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={loadMore}
                className="h-8 text-[13px] text-muted-foreground"
              >
                Load more
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
