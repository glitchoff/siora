/**
 * User settings persistence — reads/writes `user_settings.skills`.
 *
 * The enabled skill set is the row-less default (core skills) unless the user
 * has customized. Row existence is the "has customized" signal, so a user who
 * turns everything off stores `[]` and does NOT get core skills back — the
 * `[]`-vs-default ambiguity is resolved by whether a row exists, not by the
 * array contents.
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