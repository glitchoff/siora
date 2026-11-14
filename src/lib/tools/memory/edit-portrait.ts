/**
 * Portrait editing — append-only.
 *
 * **Nothing here rewrites the portrait.** The portrait sits at the front of the
 * provider cache prefix; a rewrite at position N invalidates every cached turn
 * after it, which re-bills the whole conversation. So an edit is expressed as a
 * new line appended to the log, and a deletion is a tombstone appended to the
 * log. The earlier text stays exactly where it was.
 *
 * The previous implementation filtered paragraphs by substring
 * (`paragraph.includes(topic)`) and re-joined them, so "forget Berlin" deleted
 * every paragraph containing the word. Exact matching below is what replaces
 * that: an `oldText` that is not present verbatim, or is present more than
 * once, is an error rather than a guess.
 */
import { appendPortraitNote, getPortrait } from '#/lib/db/portrait'

export type EditResult =
  | { ok: true; content: string }
  | { ok: false; error: string }

/** Add a durable fact. Deduped against the existing log (append-only no-op). */
export async function addMemoryNote(
  userId: string,
  content: string,
): Promise<EditResult> {
  const line = content.replace(/\s+/g, ' ').trim()
  if (!line) return { ok: false, error: 'Nothing to remember.' }

  const current = (await getPortrait(userId))?.content ?? ''
  if (lineExists(current, line)) {
    // Already known. Appending it again would grow the log for no information.
    return { ok: true, content: current }
  }
  return { ok: true, content: await appendPortraitNote(userId, line) }
}

/**
 * Find-and-replace, expressed as an append.
 *
 * `oldText` must appear **exactly once** in the log. Anything else is refused
 * and the log is left untouched:
 *
 * - zero matches  → the model quoted something that is not there
 * - two matches   → a one-word `oldText` would silently rewrite several facts
 *
 * `newText: ""` records a deletion. The old line is not removed — a tombstone
 * note supersedes it, which keeps the log append-only and keeps the cache
 * prefix valid.
 */
export async function editMemoryNote(
  userId: string,
  oldText: string,
  newText: string,
): Promise<EditResult> {
  const needle = oldText.trim()
  if (!needle) return { ok: false, error: 'oldText is required.' }

  const current = (await getPortrait(userId))?.content ?? ''
  if (!current) return { ok: false, error: 'The portrait is empty.' }

  const hits = countOccurrences(current, needle)
  if (hits === 0) {
    return {
      ok: false,
      error:
        `"${needle}" does not appear verbatim in the user's memory. ` +
        `Quote an exact line from the portrait, or use add_memory for new information.`,
    }
  }
  if (hits > 1) {
    return {
      ok: false,
      error:
        `"${needle}" appears ${hits} times. Quote enough of the line to make it unique.`,
    }
  }

  const replacement = newText.replace(/\s+/g, ' ').trim()
  const note = replacement
    ? `[correction] "${needle}" → "${replacement}"`
    : `[removed] "${needle}"`
  return { ok: true, content: await appendPortraitNote(userId, note) }
}

/** Delete by exact text — a tombstone append, never a removal. */
export async function deleteMemoryNote(
  userId: string,
  oldText: string,
): Promise<EditResult> {
  return editMemoryNote(userId, oldText, '')
}

function lineExists(content: string, line: string): boolean {
  const wanted = line.toLowerCase()
  return content
    .split('\n')
    .some((l) => l.trim().toLowerCase() === wanted)
}

/** Overlapping occurrences included — "aa" in "aaa" is two, not one. */
function countOccurrences(haystack: string, needle: string): number {
  let count = 0
  let from = 0
  for (;;) {
    const at = haystack.indexOf(needle, from)
    if (at === -1) return count
    count++
    from = at + 1
  }
}
