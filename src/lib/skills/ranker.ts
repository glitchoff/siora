/**
 * Skill search ranking — simple weighted token overlap.
 *
 * At a catalog of ~a dozen skills BM25's IDF is nearly flat, so a plain
 * token-overlap scorer is just as good and far simpler. The signature is kept
 * stable (`rankSkills(query, candidates)`) so BM25 can be swapped in later if
 * the catalog grows to hundreds without touching callers.
 *
 * Weighting: matches on the skill id/name count more than matches in the
 * description. Light stemming: strip trailing s/es/ing/ed so plural/verb forms
 * line up. A query with no matches returns the candidates unchanged — at this
 * size the full list beats a failed search plus a retry.
 */
import type { SkillDef } from './catalog'

const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'with', 'on', 'in', 'at', 'use', 'when', 'wants', 'want', 'make', 'create', 'file', 'files'])

function stem(word: string): string {
  if (word.length <= 3) return word
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.endsWith('es')) return word.slice(0, -2)
  if (word.endsWith('ing')) return word.slice(0, -3)
  if (word.endsWith('ed')) return word.slice(0, -2)
  if (word.endsWith('s')) return word.slice(0, -1)
  return word
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map(stem)
    .filter((t) => !STOP.has(t))
}

/** Score a single skill against the query tokens. */
function score(queryTokens: string[], skill: SkillDef): number {
  const idTokens = tokenize(skill.skillId.replace(/[^a-z0-9]+/g, ' '))
  const descTokens = tokenize(skill.description)
  let total = 0
  for (const q of queryTokens) {
    if (idTokens.includes(q)) total += 3
    if (descTokens.includes(q)) total += 1
  }
  return total
}

/**
 * Rank candidates by relevance to `query`. Returns candidates unchanged when
 * nothing overlaps, so the model always gets something to choose from.
 */
export function rankSkills(query: string, candidates: SkillDef[]): SkillDef[] {
  const trimmed = query.trim()
  if (!trimmed) return candidates
  const queryTokens = tokenize(trimmed)
  if (queryTokens.length === 0) return candidates

  const scored = candidates
    .map((s) => ({ s, score: score(queryTokens, s) }))
    .sort((a, b) => b.score - a.score)

  const matches = scored.filter((x) => x.score > 0).map((x) => x.s)
  return matches.length > 0 ? matches : candidates
}