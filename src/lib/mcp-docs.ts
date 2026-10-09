/**
 * Hand-written guides for catalogue connectors.
 *
 * Content lives in `content/mcp/<slug>.mdx` and is bundled at build time with
 * `import.meta.glob`, the same way `lib/source.ts` handles the blog. Do NOT
 * switch this to `node:fs` + `process.cwd()` the way siora-chat does: those
 * builtins do not exist in workerd, and reading the filesystem at request time
 * broke the whole Cloudflare build.
 *
 * A connector without a guide still gets a page — `getConnectorGuide` returns
 * null and the route renders the catalogue entry plus the shared
 * "how connecting works" explainer. Guides are additive, never load-bearing.
 */

export type ConnectorGuide = {
  slug: string
  title: string
  description: string
  content: string
}

const rawGuides: Record<string, string> = (() => {
  const modules = import.meta.glob<string>('../../content/mcp/*.mdx', {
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

function parseFrontmatter(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of block.split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim()
    if (!key) continue
    out[key] = unquote(line.slice(separator + 1))
  }
  return out
}

function toGuide(slug: string, raw: string): ConnectorGuide {
  const { data, content } = splitFrontmatter(raw)
  const meta = parseFrontmatter(data)
  return {
    slug,
    title: meta.title || slug,
    // Falls back to the catalogue description at the call site, so a guide that
    // omits `description` still produces sane meta tags.
    description: meta.description || '',
    content,
  }
}

export function getConnectorGuide(slug: string): ConnectorGuide | null {
  const raw = rawGuides[slug]
  return raw === undefined ? null : toGuide(slug, raw)
}

export function getConnectorGuideSlugs(): string[] {
  return Object.keys(rawGuides)
}