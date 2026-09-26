/**
 * Database helpers.
 *
 * One module per kind of write/read, grouped by the table it owns. API routes
 * import from here (always dynamically, so the Drizzle/pg client never enters
 * the browser bundle) and never build queries themselves.
 *
 * - `threads.ts`  — thread lifecycle and ownership
 * - `messages.ts` — conversation history (`parts` jsonb, AI SDK UIMessage shape)
 *
 * The connection itself comes from `#/db` (`getDb`), which resolves the
 * platform-appropriate client.
 */
export {
  createThread,
  deleteThread,
  ensureThread,
  getThread,
  listThreads,
  renameThread,
  touchThread,
  THREADS_PAGE_SIZE,
  type ThreadSummary,
} from './threads.ts'

export {
  deleteMessages,
  listMessages,
  saveMessage,
  saveMessages,
  saveMessagesQuietly,
  type StoredMessage,
} from './messages.ts'
