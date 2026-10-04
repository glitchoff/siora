/**
 * Upload service — presigned R2 upload + confirm. Ported from siora-chat
 * `lib/services/upload.ts`, adapted to run inside the CF Worker using `s3mini`
 * (native SigV4 S3 client). Billing/feature-limits are stubbed.
 */
import { getR2Client } from '#/lib/r2'
import { getDb } from '#/db'
import { uploads, threads } from '#/db/schema'
import { eq } from 'drizzle-orm'
import { getBindings } from '#/lib/bindings'
import {
  UPLOAD_PRESIGN_EXPIRES_IN,
  UPLOAD_FEATURE,
  validateUploadFile,
  normalizeMimeType,
} from '#/lib/upload-config'

export type UploadRequestResult =
  | { ok: true; uploadUrl: string; key: string; fileId: string }
  | { ok: false; error: string; status: number }

export type UploadConfirmResult =
  | { ok: true; fileUrl: string; used: number; limit: number; allowed: boolean }
  | { ok: false; error: string; status: number }

/** This port has no billing — every user gets the free-tier config. */
const uploadConfig = { maxSize: 15 * 1024 * 1024, dailyLimit: Infinity }

export async function requestUpload(
  userId: string,
  fileName: string,
  fileType: string,
  fileSize: number,
  threadId?: string,
): Promise<UploadRequestResult> {
  const validationError = validateUploadFile(fileType, fileSize, uploadConfig.maxSize)
  if (validationError) {
    return {
      ok: false,
      error: validationError,
      status: fileSize > uploadConfig.maxSize ? 413 : 415,
    }
  }

  const client = await getR2Client()
  const ext = fileName.split('.').pop() ?? 'bin'
  const fileId = crypto.randomUUID()

  const key = threadId ? `${userId}/${threadId}/${fileId}-${fileName}` : `uploads/${userId}/${fileId}.${ext}`

  const uploadUrl = await client.getPresignedUrl('PUT', key, UPLOAD_PRESIGN_EXPIRES_IN)

  return { ok: true, uploadUrl, key, fileId }
}

export async function confirmUpload(
  userId: string,
  key: string,
  fileId: string,
  fileName: string,
  fileType: string,
  fileSize: number,
  threadId?: string,
): Promise<UploadConfirmResult> {
  const client = await getR2Client()
  const b = await getBindings()
  const publicUrl = b.R2_PUBLIC_URL

  const exists = await client.objectExists(key)
  if (!exists) {
    return {
      ok: false,
      error: 'Upload not found in storage. Please try uploading again.',
      status: 404,
    }
  }

  const fileUrl = publicUrl ? `${publicUrl}/${key}` : key

  let effectiveThreadId: string | undefined = threadId
  if (effectiveThreadId) {
    const db = await getDb()
    const existing = await db
      .select({ id: threads.id })
      .from(threads)
      .where(eq(threads.id, effectiveThreadId))
      .limit(1)
    if (existing.length === 0) {
      effectiveThreadId = undefined
    }
  }

  const db = await getDb()
  await db.insert(uploads).values({
    id: fileId,
    userId,
    threadId: effectiveThreadId ?? null,
    fileKey: key,
    fileUrl,
    fileName,
    fileSize,
    fileType: normalizeMimeType(fileName, fileType),
  })

  // Track per-day file upload usage (best-effort, non-blocking).
  void import('#/lib/services/feature-usage').then(({ recordFeatureUse }) =>
    recordFeatureUse(userId, UPLOAD_FEATURE),
  )

  return { ok: true, fileUrl, used: 1, limit: uploadConfig.dailyLimit, allowed: true }
}

export { UPLOAD_FEATURE }