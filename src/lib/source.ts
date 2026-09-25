import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'

const BLOG_DIR = path.resolve(process.cwd(), 'content/blog')

export type BlogPostMeta = {
  path: string
  slug: string
  title: string
  description: string
  date: string
  tags: string[]
  author: string
}

function readPost(slug: string) {
  const file = path.join(BLOG_DIR, `${slug}.mdx`)
  if (!fs.existsSync(file)) return null
  const raw = fs.readFileSync(file, 'utf-8')
  const { data, content } = matter(raw)
  return { data, content }
}

export function getBlogPosts(): BlogPostMeta[] {
  const files = fs.readdirSync(BLOG_DIR).filter((f) => f.endsWith('.mdx'))

  return files
    .map((file) => {
      const slug = file.replace(/\.mdx$/, '')
      const post = readPost(slug)
      if (!post) return null

      return {
        path: slug,
        slug,
        title: String(post.data.title ?? slug),
        description: String(post.data.description ?? ''),
        date: String(post.data.date ?? ''),
        tags: (post.data.tags as string[]) ?? [],
        author: String(post.data.author ?? ''),
      }
    })
    .filter((p): p is BlogPostMeta => p !== null)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
}

export function getBlogPostMeta(slug: string): BlogPostMeta | null {
  const post = readPost(slug)
  if (!post) return null

  return {
    path: slug,
    slug,
    title: String(post.data.title ?? slug),
    description: String(post.data.description ?? ''),
    date: String(post.data.date ?? ''),
    tags: (post.data.tags as string[]) ?? [],
    author: String(post.data.author ?? ''),
  }
}

export function getBlogPostContent(slug: string): string | null {
  return readPost(slug)?.content ?? null
}