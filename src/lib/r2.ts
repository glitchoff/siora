import { S3mini } from 's3mini'
import { getBindings } from '#/lib/bindings'

/**
 * R2 client via `s3mini` — a zero-dependency SigV4 S3 client that runs
 * natively in Cloudflare Workers (no nodejs_compat / bundling issues). The
 * endpoint is bucket-scoped, per s3mini's API.
 *
 * Used to mint presigned PUT URLs for direct-to-bucket uploads and to verify
 * an object exists after upload.
 */
export async function getR2Client(): Promise<S3mini> {
  const b = await getBindings()
  const accountId = b.R2_ACCOUNT_ID
  const accessKeyId = b.R2_ACCESS_KEY_ID
  const secretAccessKey = b.R2_SECRET_ACCESS_KEY
  const bucket = b.R2_BUCKET_NAME || 'siora-chat-bucket'
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'R2 credentials missing (R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY)',
    )
  }
  return new S3mini({
    accessKeyId,
    secretAccessKey,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com/${bucket}`,
    region: 'auto',
  })
}