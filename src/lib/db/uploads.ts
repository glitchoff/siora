/**
 * Upload persistence.
 */
import { and, eq, desc, lt } from 'drizzle-orm'
import { getDb } from '#/db'
import { uploads } from '#/db/schema'

export interface UploadRow {
  id: string
  threadId: string | null
  fileKey: string
  fileUrl: string
  fileName: string
  fileSize: number
  fileType: string
  createdAt: Date
}

export const UPLOADS_PAGE_SIZE = 20

/** List a user's uploads, newest first, with cursor pagination. */
export async function listUploads(
  userId: string,
  opts: { limit?: number; cursor?: string | null },
): Promise<{ uploads: UploadRow[]; nextCursor: string | null }> {
  const db = await getDb()
  const limit = Math.min(opts.limit ?? UPLOADS_PAGE_SIZE, 60)
  const conditions = [eq(uploads.userId, userId)]
  if (opts.cursor) {
    conditions.push(lt(uploads.createdAt, new Date(opts.cursor)))
  }

  const rows = await db
    .select({
      id: uploads.id,
      threadId: uploads.threadId,
      fileKey: uploads.fileKey,
      fileUrl: uploads.fileUrl,
      fileName: uploads.fileName,
      fileSize: uploads.fileSize,
      fileType: uploads.fileType,
      createdAt: uploads.createdAt,
    })
    .from(uploads)
    .where(and(...conditions))
    .orderBy(desc(uploads.createdAt))
    .limit(limit + 1)

  const hasMore = rows.length > limit
  if (hasMore) rows.pop()
  const normalized = rows.map((r) => ({ ...r, createdAt: r.createdAt ?? new Date(0) }))
  const nextCursor =
    hasMore && normalized.length > 0 ? normalized[normalized.length - 1].createdAt.toISOString() ?? null : null

  return { uploads: normalized, nextCursor }
}

/** Fetch a single upload owned by the user. */
export async function getUpload(userId: string, id: string): Promise<UploadRow | null> {
  const db = await getDb()
  const row = await db
    .select({
      id: uploads.id,
      threadId: uploads.threadId,
      fileKey: uploads.fileKey,
      fileUrl: uploads.fileUrl,
      fileName: uploads.fileName,
      fileSize: uploads.fileSize,
      fileType: uploads.fileType,
      createdAt: uploads.createdAt,
    })
    .from(uploads)
    .where(and(eq(uploads.id, id), eq(uploads.userId, userId)))
    .limit(1)
  if (!row[0]) return null
  return { ...row[0], createdAt: row[0].createdAt ?? new Date(0) }
}

/** Delete the DB record for an upload owned by the user. Returns the row deleted (for R2 cleanup). */
export async function deleteUploadRecord(userId: string, id: string): Promise<UploadRow | null> {
  const db = await getDb()
  const existing = await getUpload(userId, id)
  if (!existing) return null
  await db.delete(uploads).where(and(eq(uploads.id, id), eq(uploads.userId, userId)))
  return existing
}