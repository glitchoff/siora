export interface DuckDuckGoResult {
  title: string
  url: string
  snippet: string
}

function unwrapDuckDuckGoUrl(href: string): string {
  try {
    if (href.includes('duckduckgo.com/l/')) {
      const u = new URL(href, 'https://duckduckgo.com')
      const real = u.searchParams.get('uddg')
      if (real) return decodeURIComponent(real)
    }
  } catch {}
  return href
}

export async function scrapeDuckDuckGo(
  query: string,
  maxResults = 10,
): Promise<{ results: DuckDuckGoResult[]; source: 'duckduckgo' }> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  const html = await res.text()
  const results: DuckDuckGoResult[] = []
  const linkRe = /<a[^>]+class="result__a"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  const snippetRe = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi
  let match: RegExpExecArray | null
  while ((match = linkRe.exec(html)) !== null && results.length < maxResults) {
    const snippetMatch = snippetRe.exec(html)
    results.push({
      title: match[2].replace(/<[^>]*>/g, '').trim(),
      url: unwrapDuckDuckGoUrl(match[1]),
      snippet: snippetMatch ? snippetMatch[1].replace(/<[^>]*>/g, '').trim() : '',
    })
  }
  return { results, source: 'duckduckgo' }
}