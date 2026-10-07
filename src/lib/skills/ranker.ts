/**
 * Skill search ranking — BM25-style term weighting with fuzzy (edit-distance)
 * token matching. Pure lexical, no ML model.
 *
 * Tokenizes each skill into weighted fields (id > description > repo), scores a
 * query with BM25 term weights (idf over the candidate set, saturated term
 * frequency), and matches tokens fuzzily (edit distance ≤1, or one token being
 * a prefix of the other) so typos and partial words still hit. A query with no
 * matches returns the candidates unchanged — at this size the full list beats a
 * failed search plus a retry.
 *
 * The signature stays stable (`rankSkills(query, candidates)`) so both the
 * `/skills` page and `sandbox_search_skill` share it.
 */
import type { SkillDef } from './catalog'

const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'with', 'on', 'in', 'at',
  'use', 'when', 'wants', 'want', 'make', 'create', 'file', 'files', 'skill',
  'skills', 'for', 'their', 'your', 'output', 'user', 'text', 'page',
])

/**
 * Synonym / tag expansion — model-free aliases so a query's wording hits a
 * skill's canonical terms even when they don't literally overlap. Acts as the
 * per-skill "tag" layer without editing every catalog entry.
 */
const SYNONYMS: Record<string, string[]> = {
  pptx: ['powerpoint', 'slides', 'deck', 'slideshow'],
  slides: ['deck', 'presentation', 'powerpoint', 'pptx'],
  presentation: ['deck', 'slides', 'powerpoint'],
  resume: ['cv', 'curriculum', 'job', 'career', 'application'],
  cv: ['resume', 'curriculum'],
  job: ['resume', 'career', 'role', 'hiring'],
  career: ['resume', 'job', 'cv'],
  design: ['ui', 'frontend', 'web', 'interface', 'landing'],
  ui: ['design', 'frontend', 'interface', 'ux'],
  frontend: ['design', 'ui', 'web', 'landing'],
  ux: ['ui', 'usability', 'design', 'interface'],
  usability: ['ux', 'heuristics', 'audit'],
  seo: ['search', 'ranking', 'visibility', 'geo', 'aeo'],
  geo: ['seo', 'search', 'ranking', 'visibility'],
  visibility: ['seo', 'geo', 'search', 'ranking'],
  citation: ['references', 'bibliography', 'cite'],
  reference: ['citation', 'bibliography', 'cite'],
  brainstorm: ['ideate', 'idea', 'ideation', 'explore'],
  ideate: ['brainstorm', 'idea', 'ideation'],
  plan: ['planning', 'roadmap', 'strategy', 'wayfinder'],
  teach: ['learn', 'explain', 'tutor', 'lesson'],
  learn: ['teach', 'tutorial', 'lesson'],
  sql: ['query', 'database', 'rdbms'],
  query: ['sql', 'database'],
  database: ['sql', 'query', 'rdbms'],
  latex: ['tex', 'paper', 'academic', 'manuscript'],
  academic: ['paper', 'research', 'latex', 'manuscript', 'scholar'],
  paper: ['academic', 'latex', 'research', 'manuscript'],
  research: ['academic', 'paper', 'literature'],
  literature: ['research', 'academic', 'citation'],
  deck: ['slides', 'presentation', 'powerpoint', 'pptx'],
  pdf: ['document', 'invoice', 'report'],
  docx: ['word', 'letter', 'document', 'report'],
  word: ['docx', 'document', 'letter'],
  excel: ['xlsx', 'spreadsheet', 'table'],
  chart: ['graph', 'visualization', 'plot', 'data'],
  graph: ['chart', 'visualization', 'plot'],
  visualize: ['chart', 'graph', 'plot', 'data'],
  write: ['writing', 'copy', 'prose', 'text'],
  writing: ['copy', 'prose', 'text', 'write'],
  copy: ['writing', 'prose', 'marketing'],
  marketing: ['copy', 'seo', 'landing'],
  concise: ['caveman', 'terse', 'compress', 'short'],
  terse: ['caveman', 'concise', 'compress'],
  compress: ['caveman', 'concise', 'terse', 'tokens'],
  prototyp: ['prototype', 'throwaway', 'experiment'],
  experiment: ['prototype', 'prototyp', 'test'],
  wizard: ['step', 'guided', 'setup', 'flow'],
  setup: ['wizard', 'config', 'configure'],
  gif: ['animation', 'animate', 'motion'],
  animate: ['animation', 'gif', 'motion'],
  animation: ['animate', 'gif', 'motion'],
  dea: ['unslop', 'deslop', 'polish', 'clean'],
  unslop: ['dea', 'deslop', 'polish', 'slop'],
  deslop: ['dea', 'unslop', 'clean', 'slop'],
  polish: ['dea', 'unslop', 'deslop', 'refine'],
  adhd: ['focus', 'attention', 'executive'],
}

/** Expand a token list with synonyms (deduped, preserves original order). */
function expandTokens(tokens: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const t of tokens) {
    if (!seen.has(t)) {
      seen.add(t)
      out.push(t)
    }
    for (const syn of SYNONYMS[t] ?? []) {
      const st = stem(syn)
      if (!seen.has(st)) {
        seen.add(st)
        out.push(st)
      }
    }
  }
  return out
}

/** Field weight multiplier — id hits matter most, repo least. */
const FIELD_WEIGHT: Record<'id' | 'desc' | 'repo', number> = {
  id: 4,
  desc: 1.2,
  repo: 0.6,
}

function stem(word: string): string {
  if (word.length <= 3) return word
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.endsWith('ing')) return word.slice(0, -3)
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2)
  if (word.endsWith('s') && word.length > 4) return word.slice(0, -1)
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

/** Levenshtein distance with an early bail-out; 0 ≤ result ≤ 2 here. */
function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  const lenDiff = Math.abs(a.length - b.length)
  if (lenDiff > 1) return 2 // can't be a typo within distance 1

  let prev = new Array(b.length + 1).fill(0)
  let curr = new Array(b.length + 1).fill(0)
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    let minRow = curr[0]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      if (curr[j] < minRow) minRow = curr[j]
    }
    if (minRow > 1) return 2
    const tmp = prev
    prev = curr
    curr = tmp
  }
  return prev[b.length]
}

/** True when `q` matches token `t` fuzzily: equal, ≤1 edit, or prefix. */
function tokenMatch(q: string, t: string): boolean {
  if (q === t) return true
  if (q.length > 3 && (t.startsWith(q) || q.startsWith(t))) return true
  return editDistance(q, t) <= 1
}

interface Doc {
  skill: SkillDef
  id: string[]
  desc: string[]
  repo: string[]
  terms: Map<string, { id: number; desc: number; repo: number }>
}

function buildDocs(candidates: SkillDef[]): Doc[] {
  return candidates.map((skill) => {
    const id = tokenize(skill.skillId.replace(/[^a-z0-9]+/g, ' '))
    const desc = tokenize(skill.description)
    const repo = tokenize(skill.repo.replace('/', ' '))
    const terms = new Map<string, { id: number; desc: number; repo: number }>()
    const bump = (arr: string[], field: 'id' | 'desc' | 'repo') => {
      for (const t of arr) {
        const entry = terms.get(t) ?? { id: 0, desc: 0, repo: 0 }
        entry[field]++
        terms.set(t, entry)
      }
    }
    bump(id, 'id')
    bump(desc, 'desc')
    bump(repo, 'repo')
    return { skill, id, desc, repo, terms }
  })
}

/** BM25 idf with smoothing (avoid div-by-zero on a tiny corpus). */
function idf(corpusSize: number, docFreq: number): number {
  return Math.log(1 + (corpusSize - docFreq + 0.5) / (docFreq + 0.5))
}

export function rankSkills(query: string, candidates: SkillDef[]): SkillDef[] {
  const trimmed = query.trim()
  if (!trimmed || candidates.length === 0) return candidates
  const qTokens = tokenize(trimmed)
  if (qTokens.length === 0) return candidates
  const qTerms = expandTokens(qTokens)

  const docs = buildDocs(candidates)
  const corpusSize = docs.length

  // docFrequency of each (expanded) query term across the corpus (fuzzy).
  const docFreq = new Map<string, number>()
  for (const q of qTerms) {
    let df = 0
    for (const doc of docs) {
      if (doc.id.some((t) => tokenMatch(q, t))) df++
    }
    docFreq.set(q, df)
  }

  const scored = docs.map((doc) => {
    let score = 0
    for (const q of qTerms) {
      const df = docFreq.get(q) ?? 0
      if (df === 0) continue // no doc contains it
      const w = idf(corpusSize, df)

      // Find the best-matching term per field and use its saturating tf.
      let fieldScore = 0
      for (const field of ['id', 'desc', 'repo'] as const) {
        const tokens = doc[field]
        const best = tokens.find((t) => tokenMatch(q, t))
        if (!best) continue
        const entry = doc.terms.get(best)
        const tf = entry ? entry[field] : 0
        const sat = tf / (tf + 1) // saturating term frequency
        fieldScore += sat * FIELD_WEIGHT[field]
      }
      score += w * fieldScore
    }
    return { skill: doc.skill, score }
  })

  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score)
  return hits.length > 0 ? hits.map((h) => h.skill) : candidates
}