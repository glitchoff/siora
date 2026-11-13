/**
 * `newspaper_edition` — the deterministic half of a scheduled newspaper run.
 *
 * A daily edition is the same pipeline every morning: search each beat, hand
 * the results to the model as a candidate list, and let it verify and write.
 * Doing the search here rather than leaving it to the model's own turns means:
 *
 * - the beat list comes from the setup form, not from the model's reading of
 *   a prompt;
 * - a run with no results at all skips cleanly (no model call, no charge)
 *   instead of inventing a paper to fill the space;
 * - the model gets a fixed candidate set, so two mornings cannot diverge into
 *   different shapes.
 *
 * It deliberately does NOT retrieve pages — that is per-story judgement and
 * costs a call each. The handler supplies titles, URLs and snippets; the
 * agent's skill (`news-acquisition`) owns triage and verification.
 */
// Type-only: importing `registerAction` here would be circular — actions.ts
// imports this module to register it, so the value binding would still be in
// the temporal dead zone and the worker would fail to boot. Export the handler
// and let actions.ts register it, same as chess-review.ts.
import type { ActionHandler } from '../actions'
import { resolveCountry } from '#/lib/modes/countries'

/** How many search results per beat. Enough to choose from, not to drown in. */
const RESULTS_PER_BEAT = 6
/** Beats beyond this are dropped — a paper with 8 pages is not a paper. */
const MAX_BEATS = 6

export interface NewspaperInputs {
  paper?: string
  /** ISO-3166 alpha-2, or the `auto` sentinel. */
  country?: string
  place?: string
  beats?: string
  sections?: string
  /** Standing instructions from the form — applied to every edition. */
  instructions?: string
}

/** Split a comma-separated field into trimmed, non-empty, de-duplicated values. */
function splitList(value: unknown): string[] {
  if (typeof value !== 'string') return []
  // Case-insensitive de-dup, keeping the first spelling seen ("World" over
  // "world"). The previous version built this set and then discarded it,
  // re-deriving with a case-sensitive one — so "World, world" became two beats.
  const seen = new Map<string, string>()
  for (const part of value.split(',')) {
    const v = part.trim()
    if (!v) continue
    const key = v.toLowerCase()
    if (!seen.has(key)) seen.set(key, v)
  }
  return [...seen.values()].slice(0, MAX_BEATS)
}

interface Candidate {
  beat: string
  title: string
  url: string
  snippet: string
}

/**
 * Search one beat. Uses the same `web_search` implementation the chat tool
 * wraps, minus the model-facing formatting — this runs before any model.
 *
 * `location` is the country code the setup form stored: `web_search` threads it
 * to TinyFish for regional ranking. It is passed explicitly rather than left to
 * the tool's default, which is a hardcoded `'US'`. Note the query also names the
 * place — regional ranking alone does not make a local paper local.
 */
async function searchBeat(
  beat: string,
  dateLabel: string,
  location: string,
  place: string,
): Promise<Candidate[]> {
  try {
    const { webSearchTool } = await import('#/lib/tools/web/web-search')
    const query = place ? `${beat} news ${place} ${dateLabel}` : `${beat} news ${dateLabel}`
    const result = (await webSearchTool.execute?.(
      {
        queries: [query],
        type: 'web',
        source: 'all',
        maxResults: RESULTS_PER_BEAT,
        location,
        language: 'en',
      },
      {} as never,
    )) as { results?: { title?: string; url?: string; snippet?: string }[] } | undefined

    return (result?.results ?? [])
      .filter((r) => r.url)
      .map((r) => ({
        beat,
        title: (r.title ?? '').trim(),
        url: r.url as string,
        snippet: (r.snippet ?? '').trim(),
      }))
  } catch {
    // One failing beat must not lose the edition — the others still run.
    return []
  }
}

export const newspaperEditionHandler: ActionHandler = async ({ action, inputs, timezone, country: ctxCountry }) => {
  const cfg = (inputs ?? {}) as NewspaperInputs
  const beats = splitList(cfg.beats)
  const paper = cfg.paper?.trim() || 'The Daily'
  const place = cfg.place?.trim() || ''

  // Date label for the queries and the masthead. Resolved in the schedule's
  // zone — the Worker clock is UTC and would put a 23:30 New York run on
  // tomorrow's date.
  const now = new Date()
  const fmt = (opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, ...opts }).format(now)
    } catch {
      return new Intl.DateTimeFormat('en-GB', opts).format(now)
    }
  }
  const dateLabel = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const shortDate = fmt({ month: 'long', year: 'numeric' })

  if (beats.length === 0) {
    // No beats configured means nobody has set the form up. Skip rather than
    // guess a paper into existence.
    return {
      skip: true,
      skipReason: 'no beats configured — set the beats field on the schedule',
      turns: [],
    }
  }

  // Precedence: the schedule's own context (set at setup from the detected
  // country), then the form's value, then a default. `resolveCountry` also
  // turns a pre-detection "auto" row into something concrete.
  const country = resolveCountry(cfg.country, ctxCountry || 'US')
  const candidates = (
    await Promise.all(beats.map((b) => searchBeat(b, shortDate, country, place)))
  ).flat()

  if (candidates.length === 0) {
    return {
      skip: true,
      skipReason: `no search results for beats: ${beats.join(', ')}`,
      turns: [],
    }
  }

  const byBeat = new Map<string, Candidate[]>()
  for (const c of candidates) {
    const list = byBeat.get(c.beat) ?? []
    list.push(c)
    byBeat.set(c.beat, list)
  }

  const candidateBlock = [...byBeat.entries()]
    .map(
      ([beat, list]) =>
        `### ${beat}\n${(list ?? [])
          .map((c, i) => `${i + 1}. ${c.title}\n   ${c.url}\n   ${c.snippet || '(no snippet)'}`)
          .join('\n')}`,
    )
    .join('\n\n')

  const sections = splitList(cfg.sections)
  // Both action variants can carry a free-text instruction; the form's
  // standing instructions are separate and apply to every edition.
  const standing = (cfg.instructions ?? '').trim()
  const prompt = [standing, (action.prompt ?? '').trim()].filter(Boolean).join('\n')

  return {
    skip: false,
    turns: [
      {
        chunkIndex: 0,
        content: [
          `Produce today's edition of ${paper}${place ? ` for ${place}` : ''}.`,
          `Dateline: ${dateLabel}. Country: ${country}.`,
          sections.length > 0
            ? `Lay it out with these sections, in this order: ${sections.join(', ')}.`
            : `Lay it out with the beats below as sections.`,
          prompt ? `\nStanding instructions for this edition:\n${prompt}` : '',
          '',
          '## CANDIDATE STORIES',
          'Found by searching each beat just now. These are search results, not sources —',
          'a snippet is truncated and proves nothing. Load the news-acquisition skill,',
          'retrieve the pages you intend to use, and drop anything you cannot verify.',
          '',
          candidateBlock,
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ],
  }
}
