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

/** Persist the user's enabled skill set. `[]` (everything off) is preserved. */
export async function updateUserSettings(
  userId: string,
  patch: { skills?: string[] },
): Promise<UserSettings> {
  const db = await getDb()
  const skills = patch.skills ?? []
  await db
    .insert(userSettings)
    .values({ userId, skills })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { skills, updatedAt: new Date() },
    })
  return { skills }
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