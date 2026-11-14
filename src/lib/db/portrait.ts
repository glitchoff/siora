/**
 * Portrait persistence — fixed-budget user memory injected into the system prompt.
 *
 * Each user has exactly one portrait row (userId is the PK). `getPortrait` reads
 * it; `savePortrait` upserts it with an updated `updatedAt` timestamp.
 */
import { eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { portraits as portraitsTable } from '#/db/schema.ts'

export interface Portrait {
  content: string
  updatedAt: Date | null
}

export async function getPortrait(
  userId: string,
): Promise<Portrait | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(portraitsTable)
    .where(eq(portraitsTable.userId, userId))
    .limit(1)
  if (!row) return null
  return { content: row.content, updatedAt: row.updatedAt }
}

export async function savePortrait(userId: string, content: string): Promise<void> {
  const db = await getDb()
  await db
    .insert(portraitsTable)
    .values({ userId, content })
    .onConflictDoUpdate({
      target: portraitsTable.userId,
      set: { content, updatedAt: new Date() },
    })
}

/**
 * Append one entry to the portrait log. **The only write path.**
 *
 * The portrait is the front of the provider cache prefix, so a rewrite at
 * position N invalidates every cached turn after it — the whole conversation,
 * re-billed. Appending changes nothing above the new bytes, so the prefix the
 * provider already has stays valid.
 *
 * That is why this function takes a note and not a document: there is
 * deliberately no way to express "replace the content" here. `savePortrait`
 * still exists for seeding, but nothing in the chat path may call it.
 *
 * A note is one line; embedded newlines are collapsed so a single write can
 * never masquerade as several entries.
 */
export async function appendPortraitNote(
  userId: string,
  note: string,
): Promise<string> {
  const line = note.replace(/\s+/g, ' ').trim()
  if (!line) return (await getPortrait(userId))?.content ?? ''

  const current = await getPortrait(userId)
  const base = current?.content?.trimEnd() ?? ''
  const content = base ? `${base}\n${line}` : line
  await savePortrait(userId, content)
  return content
}