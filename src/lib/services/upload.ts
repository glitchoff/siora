/**
 * Upload service — presigned R2 upload + confirm. Ported from siora-chat
 * `lib/services/upload.ts`, adapted to run inside the CF Worker using `s3mini`
 * (native SigV4 S3 client). Free users are capped at FREE_UPLOAD_DAILY_LIMIT
 * uploads/day; Pro and PAYG-credit holders are unlimited (see TICKET-037).
 */
import { getR2Client } from '#/lib/r2'
import { getDb } from '#/db'
import { uploads, threads } from '#/db/schema'
import { eq } from 'drizzle-orm'
import { getBindings } from '#/lib/bindings'
import {
  UPLOAD_PRESIGN_EXPIRES_IN,
  UPLOAD_FEATURE,
  UPLOAD_MAX_BYTES,
  FREE_UPLOAD_DAILY_LIMIT,
  validateUploadFile,
  normalizeMimeType,
} from '#/lib/upload-config'
import { hasSubscription } from '#/lib/billing/subscriptions.ts'
import { getSingleFeatureUsageToday } from '#/lib/services/feature-usage'

export type UploadRequestResult =
  | { ok: true; uploadUrl: string; key: string; fileId: string }
  | { ok: false; error: string; status: number }

export type UploadConfirmResult =
  | { ok: true; fileUrl: string; used: number; limit: number; allowed: boolean }
  | { ok: false; error: string; status: number }

/** Free users are capped; Pro subscribers upload unlimited.
 *
 *  Subscription only, deliberately. Uploads cost storage and bandwidth, not
 *  tokens, so a credit balance must not unlock them: someone who topped up once
 *  and cancelled should not keep unlimited uploads forever. */
const DAILY_LIMIT_UNLIMITED = -1

async function resolveDailyLimit(userId: string): Promise<number> {
  return (await hasSubscription(userId)) ? DAILY_LIMIT_UNLIMITED : FREE_UPLOAD_DAILY_LIMIT
}

export async function requestUpload(
  userId: string,
  fileName: string,
  fileType: string,
  fileSize: number,
  threadId?: string,
): Promise<UploadRequestResult> {
  const validationError = validateUploadFile(fileType, fileSize, UPLOAD_MAX_BYTES)
  if (validationError) {
    return {
      ok: false,
      error: validationError,
      status: fileSize > UPLOAD_MAX_BYTES ? 413 : 415,
    }
  }

  // Gate before presign, so a capped user never gets a signed URL.
  const dailyLimit = await resolveDailyLimit(userId)
  if (dailyLimit !== DAILY_LIMIT_UNLIMITED) {
    const used = await getSingleFeatureUsageToday(userId, UPLOAD_FEATURE)
    if (used >= dailyLimit) {
      return {
        ok: false,
        error: `Daily upload limit reached (${dailyLimit}/day). Upgrade to Pro for unlimited uploads.`,
        status: 429,
      }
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

  // Report today's real count against the user's real limit (-1 = unlimited).
  const limit = await resolveDailyLimit(userId)
  const used = await getSingleFeatureUsageToday(userId, UPLOAD_FEATURE)
  return {
    ok: true,
    fileUrl,
    used,
    limit,
    allowed: limit === DAILY_LIMIT_UNLIMITED || used < limit,
  }
}

export { UPLOAD_FEATURE }