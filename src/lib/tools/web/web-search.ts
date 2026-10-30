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
    "Write natural-language queries with temporal context when freshness matters (e.g. 'best laptops 2026').",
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
    const { results } = output as WebSearchOutput
    const lines = (results ?? []).map(
      (r: SearchResult, i: number) =>
        `${i + 1}. ${r.title}\n   ${r.url}\n   ${(r.snippet ?? '').slice(0, 240)}`,
    )
    return {
      type: 'text' as const,
      value: lines.length > 0 ? lines.join('\n') : 'No results found.',
    }
  },
  execute: async ({ queries, maxResults, location, language }, { context }: { context?: unknown }) => {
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