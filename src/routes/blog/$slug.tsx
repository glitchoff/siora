import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { ArrowLeft, Calendar, User } from 'lucide-react'
import { Markify } from '#/components/markify/config'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'

const getPostFn = createServerFn({ method: 'GET' })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }) => {
    const { getBlogPostMeta, getBlogPostContent } = await import('#/lib/source')
    const post = getBlogPostMeta(slug)
    if (!post) return null
    const content = getBlogPostContent(slug)
    if (!content) return null
    return { ...post, content }
  })

export const Route = createFileRoute('/blog/$slug')({
  loader: async ({ params }) => {
    const post = await getPostFn({ data: params.slug })
    if (!post) throw notFound()
    return post
  },
  component: BlogPostPage,
})

function BlogPostPage() {
  const post = Route.useLoaderData()

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_at_top,_var(--hero-a),transparent_70%)]" />

      <div className="mx-auto max-w-3xl px-4 pt-12 pb-24 sm:px-6">
        <Button variant="ghost" size="sm" className="-ml-2 mb-8">
          <Link to="/blog" className="inline-flex items-center gap-2">
            <ArrowLeft className="size-4" />
            All posts
          </Link>
        </Button>

        <header className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {post.tags.slice(0, 3).map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="rounded-full border-[var(--chip-line)] text-[var(--kicker)]"
              >
                {tag}
              </Badge>
            ))}
          </div>

          <h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
            {post.title}
          </h1>

          {post.description ? (
            <p className="text-lg leading-relaxed text-muted-foreground">{post.description}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Calendar className="size-4 opacity-70" />
              <time dateTime={post.date}>{formatDate(post.date)}</time>
            </span>
            {post.author ? (
              <span className="flex items-center gap-1.5">
                <User className="size-4 opacity-70" />
                {post.author}
              </span>
            ) : null}
          </div>
        </header>

        <div className="mt-12">
          <Markify>{post.content}</Markify>
        </div>
      </div>
    </div>
  )
}

function formatDate(date: string) {
  if (!date) return ''
  return new Date(date).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}