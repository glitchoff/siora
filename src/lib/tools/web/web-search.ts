import { tool } from 'ai'
import { z } from 'zod'
import { TinyFish } from '@tiny-fish/sdk'
import Parallel from 'parallel-web'
import { scrapeDuckDuckGo } from './duckduckgo-scrape'
import { prodConfig } from '#/lib/prod-config'
import { getBindings } from '#/lib/bindings'

let tinyFishClient: TinyFish | null = null
let parallelClient: Parallel | null = null

async function getTinyFish(): Promise<TinyFish | null> {
  if (tinyFishClient) return tinyFishClient
  const b = await getBindings()
  if (!b.TINYFISH_API_KEY) return null
  tinyFishClient = new TinyFish({ apiKey: b.TINYFISH_API_KEY })
  return tinyFishClient
}

async function getParallel(): Promise<Parallel | null> {
  if (parallelClient) return parallelClient
  const b = await getBindings()
  const apiKey = b.PARALLEL_WEB_TOKEN
  if (!apiKey) return null
  parallelClient = new Parallel({ apiKey })
  return parallelClient
}

interface SearchResult {
  title: string
  url: string
  snippet: string
}

interface WebSearchOutput {
  results: SearchResult[]
  queries: string[]
  source?: string
  complete?: boolean
}

async function searchExa(
  query: string,
  maxResults: number,
  location: string,
): Promise<SearchResult[] | null> {
  const b = await getBindings()
  const apiKey = b.EXA_API_TOKEN
  if (!apiKey) return null
  try {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        query,
        numResults: maxResults,
        type: 'auto',
        // Exa expects a lowercase country code; it ignores anything unknown.
        userLocation: location.toLowerCase(),
      }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as any
    return (data.results ?? []).map((r: any) => ({
      title: r.title ?? '',
      url: r.url ?? '',
      snippet: r.text ?? '',
    }))
  } catch {
    return null
  }
}

async function runSearch(
  query: string,
  maxResults: number,
  location: string,
  language: string,
): Promise<{ results: SearchResult[]; source: string }> {
  const engine = prodConfig.WEB_SEARCH_ENGINE
  let results: SearchResult[] | null = null
  let source = engine

  if (engine === 'tinyfish') {
    const tinyFish = await getTinyFish()
    if (tinyFish) {
      try {
        const response = await tinyFish.search.query({ query, location, language })
        results = response.results.slice(0, maxResults).map((r) => ({
          title: r.title ?? '',
          url: r.url,
          snippet: r.snippet ?? '',
        }))
      } catch { /* fall through */ }
    }
  } else if (engine === 'parallel') {
    const parallel = await getParallel()
    if (parallel) {
      try {
        const result = await parallel.search({
          search_queries: [query],
          objective: query,
          mode: 'turbo',
          advanced_settings: { max_results: maxResults },
        })
        results = result.results.map((r) => ({
          title: r.title ?? '',
          url: r.url,
          snippet: r.excerpts?.join(' ') ?? '',
        }))
      } catch { /* fall through */ }
    }
  } else if (engine === 'exa') {
    results = await searchExa(query, maxResults, location)
  }

  if (results && results.length > 0) {
    return { results, source }
  }

  const ddg = await scrapeDuckDuckGo(query, maxResults)
  return {
    results: ddg.results.map((r) => ({ title: r.title, url: r.url, snippet: r.snippet })),
    source: 'duckduckgo',
  }
}

export const webSearchTool = tool({
  description:
    'Search the web for information. Returns ranked results with titles, URLs, and snippets. ' +
    "Accepts up to 3 queries in one call — use them for distinct angles of one question (e.g. ['X review', 'X price', 'X alternatives']). " +
    "Write natural-language queries with temporal context when freshness matters (e.g. 'best laptops 2026'). " +
    'Set type: "academic" to search research papers instead of the web — then source picks the database (arxiv, pubmed, crossref, semantic_scholar), or leave it as "all" for research-grade search across them.',
  // Supplied by `buildTools` from the request's country. A plain object, not
  // `.optional()` — the AI SDK's contextSchema type rejects an optional root.
  contextSchema: z.object({ country: z.string().optional() }),
  inputSchema: z.object({
    queries: z
      .array(z.string())
      .min(1)
      .max(3)
      .describe(
        '1 to 3 search queries. One query for simple lookups; up to 3 when the question has distinct facets.',
      ),
    type: z
      .enum(['web', 'academic'])
      .optional()
      .default('web')
      .describe(
        'What to search. "web" (default) searches the open web. "academic" searches research papers — titles, authors, abstracts, venue, year, citation counts and PDF links.',
      ),
    source: z
      .enum(['all', 'arxiv', 'semantic_scholar', 'crossref', 'pubmed'])
      .optional()
      .default('all')
      .describe(
        'Database for academic search. IGNORED unless type is "academic". "all" uses research-grade search and falls back across the databases; pick one only when domain coverage matters (e.g. "pubmed" for clinical/biology, "arxiv" for CS/physics/math).',
      ),
    maxResults: z.number().optional().default(8),
    location: z
      .string()
      .optional()
      .describe(
        "Country code for regional results (e.g. 'IN', 'US', 'GB'). Omit to use the user's detected country.",
      ),
    language: z.string().optional().default('en'),
  }),
  toModelOutput: ({ output }) => {
    // Academic results have a different shape (authors, year, venue, pdfUrl),
    // so they get their own rendering rather than being squeezed into the web
    // one and silently losing the fields a citation needs.
    const out = output as WebSearchOutput & {
      academic?: boolean
      papers?: {
        title?: string
        authors?: string[] | string
        year?: number | string
        venue?: string
        url?: string
        pdfUrl?: string
        citations?: number
        abstract?: string
      }[]
    }
    if (out.academic) {
      const papers = out.papers ?? []
      if (papers.length === 0) return { type: 'text' as const, value: 'No papers found.' }
      const lines = papers.map((p, i) => {
        const authors = Array.isArray(p.authors) ? p.authors.slice(0, 3).join(', ') : (p.authors ?? '')
        const meta = [authors, p.year, p.venue, p.citations != null ? `${p.citations} citations` : null]
          .filter(Boolean)
          .join(' · ')
        const link = p.pdfUrl ?? p.url ?? ''
        return `${i + 1}. ${p.title ?? 'Untitled'}\n   ${meta}\n   ${link}\n   ${(p.abstract ?? '').slice(0, 240)}`
      })
      return { type: 'text' as const, value: lines.join('\n') }
    }
    const { results } = out
    const lines = (results ?? []).map(
      (r: SearchResult, i: number) =>
        `${i + 1}. ${r.title}\n   ${r.url}\n   ${(r.snippet ?? '').slice(0, 240)}`,
    )
    return {
      type: 'text' as const,
      value: lines.length > 0 ? lines.join('\n') : 'No results found.',
    }
  },
  execute: async (
    { queries, type, source, maxResults, location, language },
    { context }: { context?: unknown },
  ) => {
    // Academic branch. `source` only has meaning here — for a web search it is
    // ignored entirely, which is what the schema says and what the model is
    // told. Delegating to the academic tool keeps one implementation of the
    // provider fallback chain.
    if (type === 'academic') {
      const { academicSearchTool } = await import('#/lib/tools/academic/academic-search')
      const exec = academicSearchTool.execute
      if (typeof exec !== 'function') {
        throw new Error('Academic search is unavailable')
      }
      const query = queries.join(' ')
      // The academic tool declares no `contextSchema`, so its options type
      // requires a `Context` that has no shape. A cast is the honest way to
      // call it from here; the alternative is exporting an untyped wrapper.
      const res = (await exec(
        { query, source, maxResults: Math.min(maxResults ?? 5, 10) },
        { toolCallId: 'web_search_academic', messages: [] } as never,
      )) as { results?: unknown[]; source?: string }
      return {
        academic: true as const,
        papers: res.results ?? [],
        queries,
        source: res.source ?? 'academic',
      } as unknown as WebSearchOutput
    }

    // Precedence: what the model asked for, then the country detected at the
    // edge, then a last-resort default. The old code went straight to 'US',
    // which is why a user in India got US-ranked results.
    const ctxCountry = (context as { country?: string } | undefined)?.country
    const resolvedLocation = (location ?? ctxCountry ?? 'US').toUpperCase()
    const settled = await Promise.all(
      queries.map((query) =>
        runSearch(query, maxResults ?? 8, resolvedLocation, language ?? 'en'),
      ),
    )
    const results = settled.flatMap((s) => s.results)
    return {
      results,
      queries,
      source: prodConfig.WEB_SEARCH_ENGINE,
    } satisfies WebSearchOutput
  },
})