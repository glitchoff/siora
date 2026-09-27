import { getBindings } from '#/lib/bindings'

const BASE = 'https://api.cloudflare.com/client/v4/accounts'
const CHUNK_SIZE = 4000

const scrapeCache = new Map<string, string>()

export function clearScrapeCache() {
  scrapeCache.clear()
}

function getPage(text: string, page: number): { content: string | null; totalChunks: number } {
  const totalChunks = Math.ceil(text.length / CHUNK_SIZE)
  const idx = page - 1
  if (idx < 0 || idx >= totalChunks) {
    return { content: null, totalChunks }
  }
  return { content: text.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE), totalChunks }
}

export async function cloudflareScrape(
  url: string,
  page = 1,
): Promise<{ content: string | null; totalChunks: number; error: string | null }> {
  const b = await getBindings()
  const token = b.CLOUDFLARE_BROWSER_API_KEY
  const accountId = b.CLOUDFLARE_ACCOUNT_ID
  if (!token || !accountId) return { content: null, totalChunks: 0, error: 'Missing credentials' }

  const cached = scrapeCache.get(url)
  if (cached) {
    return { ...getPage(cached, page), error: null }
  }

  try {
    const res = await fetch(`${BASE}/${accountId}/browser-rendering/markdown`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url,
        gotoOptions: { waitUntil: 'domcontentloaded', timeout: 7000 },
        rejectResourceTypes: ['image', 'media', 'font', 'stylesheet'],
      }),
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) return { content: null, totalChunks: 0, error: `HTTP ${res.status}` }

    const data = (await res.json()) as any
    const fullText = (
      typeof data.result === 'string' ? data.result : (data.result?.markdown ?? '')
    ).trim()
    if (!fullText) return { content: null, totalChunks: 0, error: 'No content found' }

    scrapeCache.set(url, fullText)
    return { ...getPage(fullText, page), error: null }
  } catch (e) {
    scrapeCache.delete(url)
    return { content: null, totalChunks: 0, error: e instanceof Error ? e.message : 'Unknown error' }
  }
}