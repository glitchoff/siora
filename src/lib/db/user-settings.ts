/**
 * User settings persistence — reads/writes `user_settings`.
 *
 * `skills`: the enabled skill set is the row-less default (core skills) unless
 * the user has customized. Row existence is the "has customized" signal, so a
 * user who turns everything off stores `[]` and does NOT get core skills back —
 * the `[]`-vs-default ambiguity is resolved by whether a row exists, not by the
 * array contents.
 *
 * `memoryEnabled`: portrait injection + memory tools. Defaults on; only an
 * explicit `false` disables it.
 */
import { eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { userSettings } from '#/db/schema.ts'
import { getEnabledDefault } from '#/lib/skills/catalog'

export interface UserSettings {
  skills: string[]
  memoryEnabled: boolean
}

/** Resolved skill ids for a user — core defaults when they've never customized. */
export async function getEnabledSkillIds(userId: string): Promise<string[]> {
  const db = await getDb()
  const [row] = await db
    .select({ skills: userSettings.skills })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  return row?.skills?.length ? row.skills : getEnabledDefault()
}

/** Resolved settings for the settings UI — same defaults as the readers. */
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const db = await getDb()
  const [row] = await db
    .select({ skills: userSettings.skills, memoryEnabled: userSettings.memoryEnabled })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  return {
    skills: row?.skills?.length ? row.skills : getEnabledDefault(),
    memoryEnabled: row?.memoryEnabled !== false,
  }
}

/**
 * Persist a settings patch. Fields left out of the patch are NOT touched:
 * `skills` only overwrites when present (`[]` = everything off, preserved), and
 * `memoryEnabled` only when present — a patch of one field never clobbers the
 * other.
 */
export async function updateUserSettings(
  userId: string,
  patch: { skills?: string[]; memoryEnabled?: boolean },
): Promise<void> {
  const db = await getDb()
  const set: Partial<{ skills: string[]; memoryEnabled: boolean }> & { updatedAt: Date } = {
    updatedAt: new Date(),
  }
  if (patch.skills !== undefined) set.skills = patch.skills
  if (patch.memoryEnabled !== undefined) set.memoryEnabled = patch.memoryEnabled
  await db
    .insert(userSettings)
    .values({ userId, ...patch })
    .onConflictDoUpdate({ target: userSettings.userId, set })
}

export interface UserMemory {
  /** False when the user turned memory off — inject nothing, call no tools. */
  enabled: boolean
  /** Portrait text, or null when unset/disabled. */
  portrait: string | null
}

/**
 * Resolve what memory the model should see for this request.
 *
 * `memoryEnabled` defaults to true, and a user who has never opened settings has
 * no `user_settings` row at all — absence means "on". Only an explicit `false`
 * disables it.
 */
export async function getUserMemory(userId: string): Promise<UserMemory> {
  const db = await getDb()
  const [row] = await db
    .select({ memoryEnabled: userSettings.memoryEnabled })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  if (row?.memoryEnabled === false) return { enabled: false, portrait: null }

  const { getPortrait } = await import('#/lib/db/portrait.ts')
  const portrait = await getPortrait(userId)
  const content = portrait?.content?.trim()
  return { enabled: true, portrait: content ? content : null }
}