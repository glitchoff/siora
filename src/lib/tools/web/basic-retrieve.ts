import { tool } from 'ai'
import { z } from 'zod'

const MAX_CHARS = 10000

async function fetchViaJina(url: string): Promise<string | null> {
  try {
    const res = await fetch(`https://r.jina.ai/${encodeURIComponent(url)}`, {
      headers: {
        Accept: 'text/plain',
        'User-Agent': 'Mozilla/5.0 (compatible; SioraChat/1.0)',
      },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const text = await res.text()
    return text.substring(0, MAX_CHARS)
  } catch {
    return null
  }
}

async function fetchDirect(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const text = await res.text()
    return text.substring(0, MAX_CHARS)
  } catch {
    return null
  }
}

export const basicRetrieveTool = tool({
  description:
    'Fetch and read the content of a web page. Returns clean text. Use this when you need to read the actual content of a specific URL provided by the user.',
  inputSchema: z.object({
    url: z.string().url().describe('The URL to fetch and read'),
  }),
  execute: async ({ url }) => {
    const content = (await fetchViaJina(url)) ?? (await fetchDirect(url))
    if (!content) {
      return { url, content: null, error: 'Failed to fetch URL' }
    }
    return { url, content, error: null }
  },
})