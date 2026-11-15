import { create } from 'zustand'
import { models, DEFAULT_MODEL_SLUG, getModelBySlug, getPublicModelBySlug } from '#/lib/ai/model'
import type { UIMessage } from 'ai'
import { messageCache, evictOldestIfNeeded, clearMessageCache } from '#/lib/message-cache'
import { DEFAULT_MODE_ID, getModeConfig } from '#/lib/modes/catalog'
import {
  fetchThreadPayload,
  fetchThreads,
  createThread,
  patchThreadTitle,
  patchThreadPinned,
  deleteThread,
} from '#/lib/chat-api'
import type { ThreadListItem } from '#/lib/chat-api'
import { NAVIGATE_EVENT } from '#/lib/router'

export interface PendingMessage {
  text: string
  /**
   * Set once the chat surface has started sending this message. Lives in the
   * store (not a component ref) because `ChatBoxInner` is remounted whenever
   * `chatVersion` bumps â€” a ref-based guard is destroyed mid-send, the effect
   * re-fires, and the first message of a new chat gets POSTed twice (two user
   * bubbles, one reply). A claimed message is never sent again.
   */
  claimed?: boolean
}

type View = 'new' | 'chat'

interface ChatState {
  currentId: string | null
  currentMessages: UIMessage[]
  currentTitle: string
  /** Public slug when this thread is published, null when private. */
  currentShareSlug: string | null
  /** Published version number, when this thread has a live publication. */
  currentShareVersion: number | null
  currentMetadata: Record<string, unknown> | null
  chatVersion: number
  view: View
  selectedModelSlug: string
  /** Reasoning-effort variant id for the selected model ("" = model default). */
  selectedReasoning: string
  /** Active mode (agent/mode) id â€” see `#/lib/modes/registry`. Defaults to the main Siora mode. */
  selectedModeId: string
  /**
   * Council member model slugs, used only when `selectedModeId` is a council
   * mode. The selected model is the synthesizer; these are the members that
   * answer in parallel. Not persisted across reloads â€” a council is chosen
   * per conversation start, like Perplexity's.
   */
  councilModels: string[]
  pendingMessage: PendingMessage | null

  allThreads: ThreadListItem[]
  allThreadsHasMore: boolean
  allThreadsOffset: number
  allThreadsLoading: boolean
  isCreatingThread: boolean
  isThreadLoading: boolean
  threadError: 'not_found' | null
  branchingMsgId: string | null
  activeOutlineMsgId: string | null
  /**
   * Whether the export dialog is open.
   *
   * Lives in the store rather than in `ChatTitleBar`, because there are two
   * entry points now: the thread menu and the `/export` slash command. The
   * dialog itself still renders in the title bar â€” one instance, two triggers.
   */
  exportOpen: boolean
  setExportOpen: (open: boolean) => void

  setCurrentId: (id: string | null) => void
  setCurrentMessages: (messages: UIMessage[]) => void
  setCurrentTitle: (title: string) => void
  setShareSlug: (slug: string | null) => void
  setShareVersion: (version: number | null) => void
  setCurrentMetadata: (metadata: Record<string, unknown> | null) => void
  incrementChatVersion: () => void
  setThreadLoading: (loading: boolean) => void
  setThreadError: (err: 'not_found' | null) => void
  setActiveOutlineMsgId: (id: string | null) => void
  setSelectedModel: (slug: string) => void
  setSelectedReasoning: (reasoning: string) => void
  setSelectedMode: (modeId: string) => void
  /** Toggle a model in/out of the council. No-ops at the size bounds. */
  toggleCouncilModel: (slug: string, bounds: { min: number; max: number }) => void
  setPendingMessage: (msg: PendingMessage | null) => void

  switchToChat: (id: string, msg?: PendingMessage, title?: string) => void
  resetNewChat: () => void
  startNewChat: () => void
  switchToThread: (id: string, opts?: { title?: string; pendingMessage?: PendingMessage }) => Promise<void>
  fetchAllThreads: (opts?: { limit?: number; offset?: number; append?: boolean }) => Promise<void>
  createThread: (id: string, title?: string) => Promise<boolean>
  deleteThread: (id: string) => Promise<boolean>
  renameThread: (id: string, title: string) => Promise<boolean>
  toggleThreadPin: (id: string) => Promise<boolean>
  addThreadToList: (thread: ThreadListItem) => void
  removeThreadFromList: (id: string) => void
  updateThreadTitleLocally: (id: string, title: string) => void
  branchThread: (messageId: string) => Promise<boolean>
}

const STORAGE_KEY = 'siora-chat-store'

/**
 * Module-level switch state (owned by the store, not React):
 * - switchController aborts any in-flight thread load when a new switch starts.
 * - newThreadIds tracks threads created this session via a pendingMessage that
 *   don't exist in the DB yet â€” we must never fire a load fetch for them.
 *   Cleared once the thread appears in the cache (after the first response lands).
 */
let switchController: AbortController | null = null
const newThreadIds = new Set<string>()

type ThreadLoadPayload = { messages: UIMessage[]; title?: string; metadata?: Record<string, unknown> }

/**
 * In-flight /load requests, shared by prefetch, switchToThread's uncached
 * path and its cache-hit revalidate â€” so hovering a sidebar row and then
 * clicking it costs exactly one HTTP call.
 */
const inflightLoads = new Map<string, Promise<ThreadLoadPayload | 'not_found' | null>>()

function loadPayload(id: string, signal?: AbortSignal): Promise<ThreadLoadPayload | 'not_found' | null> {
  const existing = inflightLoads.get(id)
  if (existing) return existing
  const p = fetchThreadPayload(id, signal).finally(() => inflightLoads.delete(id))
  inflightLoads.set(id, p)
  return p
}

/**
 * Warm the message cache for a thread ahead of navigation (sidebar hover /
 * pointer-down, ChatPage mount). Skips anything already cached, already in
 * flight, or not yet a real thread. Fire-and-forget; results land in the
 * cache only â€” view state is never touched from here.
 */
export function prefetchThread(id: string) {
  if (typeof window === 'undefined') return
  if (!id || id === 'new') return
  if (messageCache.has(id) || inflightLoads.has(id) || newThreadIds.has(id)) return
  void loadPayload(id).then((data) => {
    if (data && data !== 'not_found') {
      messageCache.set(id, { messages: data.messages ?? [], metadata: data.metadata ?? null })
      evictOldestIfNeeded()
    }
  })
}

function getDefaultModelSlug(): string {
  return DEFAULT_MODEL_SLUG || models[0]?.value || ''
}

/** Read the mode id saved in thread metadata; fall back to the default. */
function getStoredModeId(metadata: Record<string, unknown> | null | undefined): string {
  const id = metadata?.modeId
  if (typeof id === 'string' && getModeConfig(id)) return id
  return DEFAULT_MODE_ID
}

export function hydrateStoredPreferences() {
  if (typeof window === 'undefined') return
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored)
      const slug = parsed.selectedModelSlug
      if (slug && typeof slug === 'string') {
        // A `byok:` slug is not in the static catalog â€” it belongs to the
        // user's own registered models, fetched from the server. Accept it here
        // so a BYOK choice survives a reload; the server validates it on use.
        if (getPublicModelBySlug(slug) || slug.startsWith('byok:')) {
          useChatStore.setState({ selectedModelSlug: slug })
        } else {
          const fallback = getPublicModelBySlug(DEFAULT_MODEL_SLUG)
          if (fallback) {
            useChatStore.setState({ selectedModelSlug: fallback.value })
            persistToStorage({ selectedModelSlug: fallback.value })
          }
        }
      }
      const reasoning = parsed.selectedReasoning
      if (reasoning && typeof reasoning === 'string') {
        useChatStore.setState({ selectedReasoning: reasoning })
      }
    }
  } catch {}
}

function persistToStorage(state: Partial<{ selectedModelSlug: string; selectedReasoning: string }>) {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    const current = stored ? JSON.parse(stored) : {}
    const patch: Record<string, unknown> = { ...current }
    if (state.selectedModelSlug !== undefined) patch.selectedModelSlug = state.selectedModelSlug
    if (state.selectedReasoning !== undefined) patch.selectedReasoning = state.selectedReasoning
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patch))
  } catch {}
}

export const useChatStore = create<ChatState>((set, get) => ({
  currentId: null,
  currentMessages: [],
  currentTitle: '',
  currentShareSlug: null,
  currentShareVersion: null,
  currentMetadata: null,
  chatVersion: 0,
  view: 'new',
  selectedModelSlug: getDefaultModelSlug(),
  selectedReasoning: '',
  selectedModeId: DEFAULT_MODE_ID,
  councilModels: [],
  pendingMessage: null,

  allThreads: [],
  allThreadsHasMore: false,
  allThreadsOffset: 0,
  allThreadsLoading: false,
  isCreatingThread: false,
  isThreadLoading: false,
  threadError: null,
  branchingMsgId: null,
  activeOutlineMsgId: null,
  exportOpen: false,
  setExportOpen: (open) => set({ exportOpen: open }),

  setCurrentId: (id) => set({ currentId: id }),
  setCurrentMessages: (messages) => set({ currentMessages: messages }),
  setCurrentTitle: (title) => set({ currentTitle: title }),
  setShareSlug: (slug) => set({ currentShareSlug: slug }),
  setShareVersion: (version) => set({ currentShareVersion: version }),
  setCurrentMetadata: (metadata) => set({ currentMetadata: metadata }),
  incrementChatVersion: () => set((s) => ({ chatVersion: s.chatVersion + 1 })),
  setThreadLoading: (loading) => set({ isThreadLoading: loading }),
  setThreadError: (err) => set({ threadError: err }),
  setActiveOutlineMsgId: (id) => set({ activeOutlineMsgId: id }),

  setSelectedModel: (slug) => {
    // A `byok:` slug belongs to a user-registered model, which lives on the
    // server and is not in the static catalog â€” `getModelBySlug` would reject
    // it and the click would silently do nothing. The server validates the slug
    // when the request is made, so accepting the prefix here is safe.
    if (!getModelBySlug(slug) && !slug.startsWith('byok:')) return
    persistToStorage({ selectedModelSlug: slug })
    set({ selectedModelSlug: slug, selectedReasoning: '' })
  },
  setSelectedReasoning: (reasoning) => {
    persistToStorage({ selectedReasoning: reasoning })
    set({ selectedReasoning: reasoning })
  },
  setSelectedMode: (modeId) => set({ selectedModeId: modeId }),
  toggleCouncilModel: (slug, { min, max }) =>
    set((s) => {
      const has = s.councilModels.includes(slug)
      if (has) {
        // Never drop below the minimum â€” the user must deselect one and pick
        // another, not end up with a one-model "council".
        if (s.councilModels.length <= min) return s
        return { councilModels: s.councilModels.filter((m) => m !== slug) }
      }
      if (s.councilModels.length >= max) return s
      return { councilModels: [...s.councilModels, slug] }
    }),
  setPendingMessage: (msg) => set({ pendingMessage: msg }),

  switchToChat: (id, msg, title) =>
    set({
      currentId: id,
      currentTitle: title ?? '',
      // Cleared until `loadThread` reads the real value: showing the previous
      // thread's slug would offer "Copy public link" for a private chat.
      currentShareSlug: null,
      currentMetadata: null,
      view: 'chat',
      pendingMessage: msg ?? null,
    }),

  resetNewChat: () => {
    switchController?.abort()
    set({
      currentId: null,
      currentTitle: '',
      currentShareSlug: null,
      currentMetadata: null,
      view: 'new',
      pendingMessage: null,
      threadError: null,
      isThreadLoading: false,
      branchingMsgId: null,
    })
  },

  startNewChat: () => {
    get().resetNewChat()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(NAVIGATE_EVENT, { detail: { kind: 'new-chat' } }),
      )
    }
  },

  switchToThread: async (id, opts) => {
    const { title, pendingMessage } = opts ?? {}

    switchController?.abort()
    const controller = new AbortController()
    switchController = controller

    set({ threadError: null, isThreadLoading: false })

    // â”€â”€ Cache hit â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const cached = messageCache.get(id)
    if (cached) {
      newThreadIds.delete(id)
      set({
        currentMessages: cached.messages,
        currentId: id,
        currentTitle: title ?? '',
        currentMetadata: cached.metadata ?? null,
        selectedModeId: getStoredModeId(cached.metadata),
        view: 'chat',
        pendingMessage: pendingMessage ?? null,
      })
      get().incrementChatVersion()

      void loadPayload(id).then((data) => {
        if (controller.signal.aborted) return
        if (data === 'not_found') {
          if (useChatStore.getState().currentId === id) {
            set({ threadError: 'not_found' })
          }
          return
        }
        if (!data) return
        const msgs = data.messages ?? []
        const isDifferent = JSON.stringify(msgs) !== JSON.stringify(cached.messages)
        messageCache.set(id, { messages: msgs, metadata: data.metadata ?? null })
        evictOldestIfNeeded()
        const activeId = useChatStore.getState().currentId
        if (activeId === id) {
          if (isDifferent) {
            set({ currentMessages: msgs })
            get().incrementChatVersion()
          }
          if (data.title && useChatStore.getState().currentTitle !== data.title) {
            set({ currentTitle: data.title })
          }
          // Publishing state lives in `shared_threads`, not on the thread row,
          // so it is fetched separately. Non-blocking: the menu shows "Publish"
          // until this lands, which is the correct default for a private chat.
          fetch(`/api/threads/${id}/publish`)
            .then((r) => (r.ok ? r.json() : null))
            .then((share: unknown) => {
              if (useChatStore.getState().currentId !== id) return
              const slug = (share as { shareSlug?: string | null } | null)?.shareSlug ?? null
              set({ currentShareSlug: slug })
            })
            .catch(() => {})
          if (
            JSON.stringify(useChatStore.getState().currentMetadata) !== JSON.stringify(data.metadata)
          ) {
            set({ currentMetadata: data.metadata ?? null })
          }
          if (
            JSON.stringify(useChatStore.getState().selectedModeId) !==
            JSON.stringify(getStoredModeId(data.metadata))
          ) {
            set({ selectedModeId: getStoredModeId(data.metadata) })
          }
        }
      })
      return
    }

    // â”€â”€ New thread (pending message) â€” thread doesn't exist in DB yet â”€
    if (pendingMessage) {
      newThreadIds.add(id)
      set({
        currentMessages: [],
        currentId: id,
        currentTitle: title ?? '',
        currentMetadata: null,
        view: 'chat',
        pendingMessage,
      })
      get().incrementChatVersion()
      return
    }

    // â”€â”€ New thread ID called again (mount effect race) â”€â”€
    if (newThreadIds.has(id)) {
      if (get().currentId === id && get().view === 'chat') return
      set({
        currentMessages: [],
        currentId: id,
        currentTitle: title ?? get().currentTitle,
        currentMetadata: null,
        view: 'chat',
        pendingMessage: pendingMessage ?? get().pendingMessage ?? null,
      })
      get().incrementChatVersion()
      return
    }

    // â”€â”€ Existing thread: uncached â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Keep a just-parked pendingMessage: `chat-page.tsx` re-calls
    // `switchToThread(id)` with no options right after `tryPrompt` parks one,
    // and the thread has no DB row or cache entry yet, so this is the branch it
    // lands in. Clearing here silently dropped every agent suggestion.
    set({
      isThreadLoading: true,
      currentMessages: [],
      currentId: id,
      currentTitle: title ?? get().currentTitle,
      currentMetadata: null,
      view: 'chat',
      pendingMessage: pendingMessage ?? get().pendingMessage ?? null,
    })

    try {
      const data = await loadPayload(id, controller.signal)
      if (controller.signal.aborted) return

      if (data === 'not_found') {
        set({ isThreadLoading: false })
        if (!newThreadIds.has(id)) {
          set({ threadError: 'not_found' })
        }
        return
      }
      if (data) {
        const msgs = data.messages ?? []
        messageCache.set(id, { messages: msgs, metadata: data.metadata ?? null })
        evictOldestIfNeeded()
        newThreadIds.delete(id)
        set({ currentMessages: msgs })
        if (data.title) set({ currentTitle: data.title })
        if (data.metadata) {
          set({ currentMetadata: data.metadata })
          set({ selectedModeId: getStoredModeId(data.metadata) })
        }
      }
    } catch {
      if (!controller.signal.aborted) set({ currentMessages: [] })
    } finally {
      if (!controller.signal.aborted) {
        set({ isThreadLoading: false })
        get().incrementChatVersion()
      }
    }
  },

  fetchAllThreads: async (opts) => {
    const limit = opts?.limit ?? 25
    const offset = opts?.offset ?? 0
    const append = opts?.append ?? false

    if (!append) {
      if (get().allThreads.length === 0) set({ allThreadsLoading: true })
    }

    try {
      const { threads, hasMore } = await fetchThreads({ limit, offset })

      if (!append) {
        set({
          allThreads: threads,
          allThreadsHasMore: hasMore,
          allThreadsOffset: threads.length,
          allThreadsLoading: false,
        })
        return
      }

      const existingIds = new Set(get().allThreads.map((t) => t.id))
      set({
        allThreads: [...get().allThreads, ...threads.filter((t) => !existingIds.has(t.id))],
        allThreadsHasMore: hasMore,
        allThreadsOffset: offset + threads.length,
      })
    } catch {
      if (!append) set({ allThreadsLoading: false })
    }
  },

  createThread: async (id, title) => {
    set({ isCreatingThread: true })
    try {
      const thread = await createThread(id, title)
      if (!thread) {
        newThreadIds.delete(id)
        return false
      }
      newThreadIds.delete(id)
      get().addThreadToList(thread)
      return true
    } catch {
      newThreadIds.delete(id)
      return false
    } finally {
      set({ isCreatingThread: false })
    }
  },

  deleteThread: async (id) => {
    try {
      const ok = await deleteThread(id)
      if (!ok) return false
      get().removeThreadFromList(id)
      clearMessageCache(id)
      if (get().currentId === id) get().startNewChat()
      return true
    } catch {
      return false
    }
  },

  renameThread: async (id, title) => {
    try {
      const saved = await patchThreadTitle(id, title)
      if (!saved) return false
      set((s) => ({
        allThreads: s.allThreads.map((t) => (t.id === id ? { ...t, title: saved } : t)),
        currentTitle: s.currentId === id ? saved : s.currentTitle,
      }))
      return true
    } catch {
      return false
    }
  },

  toggleThreadPin: async (id) => {
    const current = get().allThreads.find((t) => t.id === id)
    if (!current) return false
    const next = !current.pinned
    set((s) => ({
      allThreads: s.allThreads.map((t) => (t.id === id ? { ...t, pinned: next } : t)),
    }))
    try {
      const ok = await patchThreadPinned(id, next)
      if (!ok) {
        set((s) => ({
          allThreads: s.allThreads.map((t) => (t.id === id ? { ...t, pinned: current.pinned } : t)),
        }))
        return false
      }
      return true
    } catch {
      set((s) => ({
        allThreads: s.allThreads.map((t) => (t.id === id ? { ...t, pinned: current.pinned } : t)),
      }))
      return false
    }
  },

  addThreadToList: (thread) =>
    set((s) => ({
      allThreads: [thread, ...s.allThreads.filter((t) => t.id !== thread.id)],
    })),

  removeThreadFromList: (id) =>
    set((s) => ({ allThreads: s.allThreads.filter((t) => t.id !== id) })),

  updateThreadTitleLocally: (id, title) =>
    set((s) => ({
      currentTitle: s.currentId === id ? title : s.currentTitle,
      allThreads: s.allThreads.map((t) => (t.id === id ? { ...t, title } : t)),
    })),

  branchThread: async (messageId: string) => {
    const chatId = get().currentId
    if (!chatId) return false

    set({ branchingMsgId: messageId })
    const newThreadId = crypto.randomUUID()

    try {
      const currentTitle = get().currentTitle
      const res = await fetch(`/api/threads/${chatId}/branch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newThreadId,
          editMessageId: messageId,
          title: currentTitle ? `Fork of ${currentTitle}` : 'Forked Chat',
        }),
      })

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(err.error || 'Failed to branch conversation')
      }

      const data = (await res.json()) as {
        success?: boolean;
        thread?: { id: string; title: string; pinned?: boolean; updatedAt?: string | Date };
      };
      if (!data.thread) throw new Error('Branch returned no thread')
      const { toast } = await import('sonner')
      toast.success('Conversation branched successfully!')

      get().addThreadToList({
        id: data.thread.id,
        title: data.thread.title,
        pinned: Boolean(data.thread.pinned),
        updatedAt: (data.thread.updatedAt as string) ?? new Date().toISOString(),
      })

      const { goToThread } = await import('#/lib/router')
      goToThread({ threadId: newThreadId, title: data.thread.title })
      return true
    } catch (error: any) {
      const { toast } = await import('sonner')
      toast.error(error.message || 'An error occurred while branching.')
      return false
    } finally {
      set({ branchingMsgId: null })
    }
  },
}))
