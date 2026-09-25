import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import { createServerFn } from '@tanstack/react-start'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Input } from '#/components/ui/input'

const getBlogPostsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const { getBlogPosts } = await import('#/lib/source')
  return getBlogPosts()
})

export const Route = createFileRoute('/blog/')({
  loader: () => getBlogPostsFn(),
  component: BlogIndex,
})

function BlogIndex() {
  const posts = Route.useLoaderData()
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return posts
    return posts.filter((post) =>
      [post.title, post.description, ...post.tags].some((value) =>
        value.toLowerCase().includes(q),
      ),
    )
  }, [posts, query])

  const [featured, ...rest] = filtered

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,_var(--hero-a),transparent_70%)]" />

      <div className="mx-auto max-w-6xl px-4 pt-16 pb-24 sm:px-6 sm:pt-24">
        <section className="mx-auto max-w-3xl text-center">
          <Badge
            variant="outline"
            className="mb-6 inline-flex items-center gap-2 rounded-full border-[var(--chip-line)] bg-[var(--chip-bg)] px-3.5 py-1.5 text-xs font-semibold tracking-wider text-[var(--kicker)] uppercase backdrop-blur"
          >
            <Sparkles className="size-3.5" />
            The Siora AI Journal
          </Badge>

          <h1 className="text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            Notes on <span className="text-[var(--lagoon-deep)]">agents</span>,{' '}
            <span className="text-[var(--palm)]">models</span> &amp; the future of AI
          </h1>

          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Deep dives into MCP protocols, agentic workflows, model releases, and product
            updates from the Siora team.
          </p>

          <div className="relative mx-auto mt-9 max-w-lg">
            <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search articles, topics, or tags..."
              className="h-12 rounded-full border-[var(--line)] bg-[var(--surface)] pr-10 pl-11 shadow-sm backdrop-blur-md"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-4 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        </section>

        {!featured ? (
          <Card className="mx-auto mt-20 max-w-md rounded-3xl border-[var(--line)] bg-[var(--surface)] py-16 text-center backdrop-blur-md">
            <CardHeader className="items-center gap-2">
              <BookOpen className="size-10 text-muted-foreground/40" />
              <CardTitle className="text-lg">No articles found</CardTitle>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="rounded-full" onClick={() => setQuery('')}>
                Clear search
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <section className="mt-20">
              <div className="mb-4 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">
                  <BookOpen className="size-3.5 text-[var(--lagoon-deep)]" />
                  Featured
                </span>
                <span className="text-xs text-muted-foreground">
                  {filtered.length} article{filtered.length === 1 ? '' : 's'}
                </span>
              </div>

              <Link
                to="/blog/$slug"
                params={{ slug: featured.slug }}
                className="group block"
              >
                <Card className="relative overflow-hidden rounded-3xl border-[var(--chip-line)] bg-[var(--surface-strong)] p-0 backdrop-blur-xl transition-all duration-300 group-hover:-translate-y-0.5 group-hover:border-[var(--lagoon)]/40 group-hover:shadow-xl">
                  <div className="pointer-events-none absolute -top-16 -right-16 size-72 rounded-full bg-[var(--hero-a)] blur-3xl transition-opacity group-hover:opacity-80" />

                  <div className="relative grid gap-6 p-7 sm:p-9 md:grid-cols-12 md:items-center">
                    <div className="space-y-4 md:col-span-8">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge
                          variant="outline"
                          className="flex items-center gap-1.5 border-[var(--chip-line)] text-[var(--kicker)]"
                        >
                          <Calendar className="size-3.5" />
                          <time dateTime={featured.date}>{formatDate(featured.date)}</time>
                        </Badge>
                        {featured.author ? (
                          <span className="flex items-center gap-1.5">{featured.author}</span>
                        ) : null}
                      </div>

                      <h2 className="text-2xl leading-tight font-bold tracking-tight transition-colors group-hover:text-[var(--lagoon-deep)] sm:text-3xl">
                        {featured.title}
                      </h2>

                      <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                        {featured.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] pt-5 md:col-span-4 md:flex-col md:items-end md:border-t-0 md:border-l md:pt-0 md:pl-8">
                      <div className="hidden size-12 items-center justify-center rounded-2xl border border-[var(--chip-line)] bg-[var(--chip-bg)] md:flex">
                        <Zap className="size-5 text-[var(--lagoon-deep)]" />
                      </div>
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--lagoon-deep)]">
                        Read article
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            </section>

            {rest.length > 0 ? (
              <section className="mt-16 space-y-6">
                <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">
                  <Zap className="size-3.5 text-[var(--lagoon-deep)]" />
                  More articles
                </h2>

                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {rest.map((post) => (
                    <Link
                      key={post.path}
                      to="/blog/$slug"
                      params={{ slug: post.slug }}
                      className="group block h-full"
                    >
                      <Card className="flex h-full flex-col justify-between gap-6 rounded-2xl border-[var(--line)] bg-[var(--surface)] p-6 backdrop-blur-md transition-all duration-300 group-hover:-translate-y-1 group-hover:border-[var(--lagoon)]/30 group-hover:shadow-lg">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="font-semibold text-[var(--lagoon-deep)]">
                              {post.tags[0] ? post.tags[0].toUpperCase() : 'ARTICLE'}
                            </span>
                          </div>

                          <CardTitle className="line-clamp-2 text-lg leading-snug font-bold tracking-tight transition-colors group-hover:text-[var(--lagoon-deep)]">
                            {post.title}
                          </CardTitle>

                          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                            {post.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between border-t border-[var(--line)] pt-4 text-xs text-muted-foreground">
                          <time dateTime={post.date}>{formatDate(post.date)}</time>
                          <span className="flex items-center gap-1 font-semibold text-[var(--lagoon-deep)]">
                            Read
                            <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </div>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            <Card className="mt-20 overflow-hidden rounded-3xl border-[var(--chip-line)] bg-[radial-gradient(ellipse_at_top_left,var(--hero-a),transparent_60%),var(--surface-strong)] p-10 text-center backdrop-blur-xl">
              <h3 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                Build with Siora
              </h3>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Connect MCP tools, run code in sandboxes, and switch between frontier models
                in one workspace.
              </p>
              <Button size="lg" className="mt-6 rounded-full">
                <Link to="/c/new" className="inline-flex items-center gap-2">
                  Start chatting free
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}

function formatDate(date: string) {
  if (!date) return ''
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}