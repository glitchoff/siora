/**
 * Recently-used agents — tracked locally in localStorage (no DB hit).
 *
 * Updated client-side whenever a chat starts in a mode. Works for anon users
 * too (they have no DB row). The enabled set is the DB-backed source of truth;
 * this is purely a convenience for the "recently used" row.
 */
import { getModeConfig } from '#/lib/modes/catalog'

const KEY = 'siora:recent-agents'
const MAX = 8

/** Read the recent mode ids, newest first. */
export function getRecentAgentIds(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string')
  } catch {
    return []
  }
}

/** Record a mode as used, bumping it to the front (deduped, capped). */
export function touchRecentAgent(modeId: string): void {
  if (typeof window === 'undefined') return
  if (!getModeConfig(modeId)) return
  try {
    const next = [modeId, ...getRecentAgentIds().filter(id => id !== modeId)].slice(0, MAX)
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* ignore storage failures */
  }
}

/** The recently-used mode configs, newest first. */
export function getRecentAgentModes(): NonNullable<ReturnType<typeof getModeConfig>>[] {
  return getRecentAgentIds()
    .map(id => getModeConfig(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
}