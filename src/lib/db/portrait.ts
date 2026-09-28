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