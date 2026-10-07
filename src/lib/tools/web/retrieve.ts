import { tool } from 'ai'
import { z } from 'zod'
import { TinyFish } from '@tiny-fish/sdk'
import { cloudflareScrape } from './cloudflare-scrape'
import { getBindings } from '#/lib/bindings'

const CHUNK_SIZE = 4000

interface RetrieveResult {
  url: string
  content: string | null
  totalChunks: number
  error: string | null
  page?: number
}

async function getTinyFish(): Promise<TinyFish | null> {
  const b = await getBindings()
  if (!b.TINYFISH_API_KEY) return null
  return new TinyFish({ apiKey: b.TINYFISH_API_KEY })
}

function paginate(text: string, page: number): { content: string | null; totalChunks: number } {
  const totalChunks = Math.ceil(text.length / CHUNK_SIZE)
  const idx = page - 1
  if (idx < 0 || idx >= totalChunks) return { content: null, totalChunks }
  return { content: text.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE), totalChunks }
}

async function fetchSingle(
  url: string,
  page: number,
  opts: { links: boolean; image_links: boolean },
): Promise<{ url: string; content: string | null; totalChunks: number; error: string | null }> {
  const cf = await cloudflareScrape(url, page)
  if (cf.content) {
    return { url, content: cf.content, totalChunks: cf.totalChunks, error: null }
  }
  if (!cf.error && cf.totalChunks > 0) {
    return { url, content: null, totalChunks: cf.totalChunks, error: `Page ${page} out of range` }
  }

  const tf = await getTinyFish()
  if (tf) {
    try {
      const res = await tf.fetch.getContents({
        urls: [url],
        format: 'markdown',
        links: opts.links,
        image_links: opts.image_links,
        per_url_timeout_ms: 10000,
      })
      const hit = res.results.find((r) => r.url === url)
      const text = typeof hit?.text === 'string' ? hit.text : null
      if (text) {
        const { content, totalChunks } = paginate(text.trim(), page)
        if (content) return { url, content, totalChunks, error: null }
        return {
          url,
          content: null,
          totalChunks: Math.ceil(text.trim().length / CHUNK_SIZE),
          error: `Page ${page} out of range`,
        }
      }
    } catch {
      // fall through to the error below
    }
  }

  return { url, content: null, totalChunks: 0, error: cf.error ?? 'No content retrieved' }
}

export const retrieveTool = tool({
  description:
    'Fetch and read the full text content of one or more web page URLs. Use for articles, docs, and blog posts — not for academic papers. Pagination applies only when fetching a single URL.',
  inputSchema: z.object({
    urls: z.array(z.string()).describe('URL(s) to fetch'),
    page: z
      .number()
      .optional()
      .default(1)
      .describe('Page for the first URL (1-based). Only works when urls has exactly 1 entry.'),
    links: z.boolean().optional().default(true).describe('Include outbound links in fetched content (default true)'),
    image_links: z.boolean().optional().default(false).describe('Include image links in fetched content (default false)'),
  }),
  toModelOutput: ({ output }) => {
    const results = (output as { results?: RetrieveResult[] }).results ?? []
    const blocks = results.map((r, i) => {
      if (!r?.content) return `[${i + 1}] ${r.url ?? 'page'} failed: ${r.error ?? 'no content'}`
      return r.totalChunks > 1 ? `${r.content}\n\n[page ${r.page ?? 1}/${r.totalChunks} continues...]` : r.content
    })
    return {
      type: 'text' as const,
      value: blocks.length > 0 ? blocks.join('\n\n---\n\n') : 'No content retrieved.',
    }
  },
  execute: async ({ urls, page, links, image_links }) => {
    const opts = { links: links ?? true, image_links: image_links ?? false }
    const results = await Promise.all(
      urls.map((url, i) => fetchSingle(url, i === 0 ? (page ?? 1) : 1, opts)),
    )
    const withPage = results.map((r, i) => ({ ...r, page: i === 0 ? (page ?? 1) : 1 }))
    return { results: withPage }
  },
})