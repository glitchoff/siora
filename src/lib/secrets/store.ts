/**
 * Encrypted credential storage — one implementation for every user-supplied
 * secret.
 *
 * AES-256-GCM with `MASTER_KEY` from the worker environment. `MASTER_KEY` is
 * required and we throw when it is absent rather than silently degrading.
 *
 * Used by BYOK provider keys (`lib/ai/byok.ts`) and delivery channel
 * credentials (`lib/delivery/*`). Both store into the same `secrets` table, one
 * row per `user_id + secret_key`, so the two features cannot drift into two
 * different crypto paths — the kind of split that ends in one of them being
 * subtly wrong.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { secrets as secretsTable } from '#/db/schema.ts'

async function masterKey(): Promise<string> {
  const { getBindings } = await import('#/lib/bindings.ts')
  const b = await getBindings()
  const key = b.MASTER_KEY?.trim()
  if (!key) throw new Error('MASTER_KEY is required to store credentials')
  return key
}

function keyBytes(key: string): Buffer {
  const b = Buffer.from(key)
  // Accept hex (64 chars) or any >= 32-byte raw string.
  if (b.length === 64 && /^[0-9a-fA-F]+$/.test(key)) return Buffer.from(key, 'hex')
  if (b.length >= 32) return b.subarray(0, 32)
  throw new Error('MASTER_KEY must be at least 32 bytes (or 64 hex chars)')
}

export function encryptWith(plaintext: string, key: string): { ciphertext: string; iv: string } {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv)
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return {
    ciphertext: Buffer.concat([enc, cipher.getAuthTag()]).toString('base64'),
    iv: iv.toString('base64'),
  }
}

export function decryptWith(ciphertext: string, iv: string, key: string): string {
  const raw = Buffer.from(ciphertext, 'base64')
  const authTag = raw.subarray(raw.length - 16)
  const data = raw.subarray(0, raw.length - 16)
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

/** Store (or replace) an encrypted credential under a namespaced key. */
export async function putSecret(
  userId: string,
  secretKey: string,
  payload: unknown,
): Promise<void> {
  const db = await getDb()
  const { ciphertext, iv } = encryptWith(JSON.stringify(payload), await masterKey())
  await db
    .insert(secretsTable)
    .values({ userId, secretKey, ciphertext, iv })
    .onConflictDoUpdate({
      target: [secretsTable.userId, secretsTable.secretKey],
      set: { ciphertext, iv },
    })
}

/** Read and decrypt a credential, or null when absent/undecryptable. */
export async function readSecret<T>(userId: string, secretKey: string): Promise<T | null> {
  const db = await getDb()
  const [row] = await db
    .select()
    .from(secretsTable)
    .where(and(eq(secretsTable.userId, userId), eq(secretsTable.secretKey, secretKey)))
  if (!row) return null
  try {
    return JSON.parse(decryptWith(row.ciphertext, row.iv, await masterKey())) as T
  } catch {
    return null
  }
}

export async function deleteSecret(userId: string, secretKey: string): Promise<void> {
  const db = await getDb()
  await db
    .delete(secretsTable)
    .where(and(eq(secretsTable.userId, userId), eq(secretsTable.secretKey, secretKey)))
}

/** Every stored secret key for a user, for cheap "is it connected?" checks. */
export async function listSecretKeys(userId: string): Promise<string[]> {
  const db = await getDb()
  const rows = await db
    .select({ secretKey: secretsTable.secretKey })
    .from(secretsTable)
    .where(eq(secretsTable.userId, userId))
  return rows.map(r => r.secretKey)
}
