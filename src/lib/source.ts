import matter from 'gray-matter'

type RawPost = {
  slug: string
  content: string
}

const rawPosts: Record<string, RawPost> = (() => {
  const modules = import.meta.glob<string>('../../content/blog/*.mdx', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  const entries: Record<string, RawPost> = {}
  for (const [filePath, content] of Object.entries(modules)) {
    const slug = filePath.split('/').pop()!.replace(/\.mdx$/, '')
    entries[slug] = { slug, content }
  }
  return entries
})()

export type BlogPostMeta = {
  path: string
  slug: string
  title: string
  description: string
  date: string
  tags: string[]
  author: string
}

function toMeta(slug: string, raw: string): BlogPostMeta {
  const { data } = matter(raw)
  return {
    path: slug,
    slug,
    title: String(data.title ?? slug),
    description: String(data.description ?? ''),
    date: String(data.date ?? ''),
    tags: (data.tags as string[]) ?? [],
    author: String(data.author ?? ''),
  }
}

export function getBlogPosts(): BlogPostMeta[] {
  return Object.values(rawPosts)
    .map((post) => toMeta(post.slug, post.content))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export function getBlogPostMeta(slug: string): BlogPostMeta | null {
  const post = rawPosts[slug]
  if (!post) return null
  return toMeta(slug, post.content)
}

export function getBlogPostContent(slug: string): string | null {
  const post = rawPosts[slug]
  if (!post) return null
  return matter(post.content).content
}
