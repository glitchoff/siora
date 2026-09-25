export type BlogPostMeta = {
  path: string
  slug: string
  title: string
  description: string
  date: string
  tags: string[]
  author: string
}

const rawPosts: Record<string, string> = (() => {
  const modules = import.meta.glob<string>('../../content/blog/*.mdx', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  const entries: Record<string, string> = {}
  for (const [filePath, content] of Object.entries(modules)) {
    const slug = filePath.split('/').pop()!.replace(/\.mdx$/, '')
    entries[slug] = content
  }
  return entries
})()

function unquote(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length > 1) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length > 1)
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function splitFrontmatter(raw: string): { data: string; content: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) return { data: '', content: raw }
  return { data: match[1], content: raw.slice(match[0].length) }
}

function parseFrontmatter(block: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const line of block.split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim()
    if (!key) continue
    const raw = line.slice(separator + 1).trim()
    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          out[key] = parsed.map((item) => String(item))
          continue
        }
      } catch {
        out[key] = raw
          .replace(/^\[/, '')
          .replace(/\]$/, '')
          .split(',')
          .map((item) => unquote(item))
          .filter(Boolean)
        continue
      }
    }
    out[key] = unquote(raw)
  }
  return out
}

function toMeta(slug: string, raw: string): BlogPostMeta {
  const data: Record<string, string | string[]> = parseFrontmatter(
    splitFrontmatter(raw).data,
  ).data
  const { title, description, date, tags, author } = data
  return {
    path: slug,
    slug,
    title: typeof title === 'string' ? title : slug,
    description: typeof description === 'string' ? description : '',
    date: typeof date === 'string' ? date : '',
    tags: Array.isArray(tags) ? tags : [],
    author: typeof author === 'string' ? author : '',
  }
}

export function getBlogPosts(): BlogPostMeta[] {
  return Object.entries(rawPosts)
    .map(([slug, raw]) => toMeta(slug, raw))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export function getBlogPostMeta(slug: string): BlogPostMeta | null {
  const raw = rawPosts[slug]
  if (raw === undefined) return null
  return toMeta(slug, raw)
}

export function getBlogPostContent(slug: string): string | null {
  const raw = rawPosts[slug]
  if (raw === undefined) return null
  return splitFrontmatter(raw).content
}
