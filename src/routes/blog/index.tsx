import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { ArrowRight, Search, X } from 'lucide-react'
import { getBlogPosts } from '#/lib/source'
import { Input } from '#/components/ui/input'
import { pageHead } from '#/lib/head'
import { site } from '#/lib/seo'

export const Route = createFileRoute('/blog/')({
  loader: () => getBlogPosts(),
  head: () =>
    pageHead({
      path: '/blog',
      title: `Blog - ${site.name}`,
      description: `Notes on agentic research, MCP integrations, model economics and building ${site.name}.`,
    }),
  component: BlogIndex,
})

/**
 * The journal reads as a publication, not an app: a masthead, a lead story set
 * like a front page, and an archive beneath it. Richness lives in the featured
 * story's typography; everything else is quiet ink on paper.
 */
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
    <div className="mx-auto max-w-6xl px-6 pt-16 pb-24 sm:pt-20">
      <header className="grid gap-10 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-8">
          <p className="text-sm font-medium text-[var(--kicker)]">
            The Siora Journal
          </p>
          <h1 className="mt-4 max-w-2xl text-4xl leading-[1.08] font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
            Notes on agents, models and the future of AI
          </h1>
        </div>

        <div className="lg:col-span-4">
          <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
            Deep dives into MCP protocols, agentic workflows, model releases, and product
            updates from the Siora team.
          </p>

          <div className="relative mt-6 max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              aria-label="Search articles"
              className="h-10 rounded-lg border-[var(--line)] bg-transparent pr-9 pl-9"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {!featured ? (
        <div className="mt-20 border-t border-[var(--line)] pt-16">
          <p className="text-sm text-muted-foreground">
            Nothing matches “{query}”.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-4 text-sm font-medium text-foreground underline underline-offset-4 hover:text-[var(--lagoon-deep)]"
          >
            Clear search
          </button>
        </div>
      ) : (
        <>
          <SectionRule label="Lead" count={`${filtered.length} article${filtered.length === 1 ? '' : 's'}`} />

          <Link to="/blog/$slug" params={{ slug: featured.slug }} className="group block">
            <article className="relative overflow-hidden rounded-xl border border-[var(--chip-line)] bg-[var(--surface)] p-6 transition-colors group-hover:border-[var(--lagoon)]/40 sm:p-8">
              <div className="grid gap-8 md:grid-cols-12">
                <div className="md:col-span-8">
                  <p className="mb-3 text-xs font-medium text-[var(--kicker)]">
                    Latest
                  </p>
                  <h2
                    className="text-3xl leading-[1.15] font-semibold tracking-[-0.02em] text-foreground transition-colors group-hover:text-[var(--lagoon-deep)] sm:text-4xl"
                  >
                    {featured.title}
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                    {featured.description}
                  </p>
                </div>

                <div className="flex flex-col justify-between gap-6 md:col-span-4 md:border-l md:border-[var(--line)] md:pl-8">
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm text-muted-foreground md:grid-cols-1">
                    <div>
                      <dt className="text-xs text-muted-foreground/70">Published</dt>
                      <dd className="mt-0.5 text-foreground">
                        <time dateTime={featured.date}>{formatDate(featured.date)}</time>
                      </dd>
                    </div>
                    {featured.author ? (
                      <div>
                        <dt className="text-xs text-muted-foreground/70">By</dt>
                        <dd className="mt-0.5 text-foreground">{featured.author}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--lagoon-deep)]">
                    Read
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </div>
              </div>
            </article>
          </Link>

          {rest.length > 0 ? (
            <>
              <SectionRule label="Archive" />

              <ol className="relative">
                {/* One continuous rail for the whole archive, drawn behind the
                    dots so it reads as a chronology rather than a table. */}
                <span
                  aria-hidden
                  className="absolute top-2 bottom-2 left-[3px] w-px bg-[var(--line)]"
                />
                {rest.map((post) => (
                  <li key={post.path}>
                    <Link
                      to={"/blog/$slug" as const}
                      params={{ slug: post.slug }}
                      className="group grid grid-cols-[1fr] items-baseline gap-x-8 gap-y-1 py-4 pl-7 sm:grid-cols-[6.5rem_1fr_auto]"
                    >
                      <div className="relative">
                        <span
                          aria-hidden
                          className="absolute top-[7px] -left-7 size-[7px] rounded-full bg-[var(--surface-strong)] ring-1 ring-[var(--line)] transition-colors group-hover:bg-[var(--lagoon)] group-hover:ring-[var(--lagoon)]"
                        />
                        <time
                          dateTime={post.date}
                          className="block text-xs whitespace-nowrap text-muted-foreground/80 tabular-nums"
                        >
                          {formatDate(post.date)}
                        </time>
                      </div>

                      <h3
                        className="text-lg leading-snug font-semibold tracking-[-0.01em] text-foreground transition-colors group-hover:text-[var(--lagoon-deep)] sm:text-xl"
                      >
                        {post.title}
                      </h3>

                      {/* Preview on hover: the description is there if you
                          linger, but it never pads out the list. Grid-rows
                          animates from 0 to 1fr so nothing shifts abruptly. */}
                      <div className="col-start-2 grid grid-rows-[0fr] overflow-hidden opacity-0 transition-[grid-template-rows,opacity] duration-200 group-hover:grid-rows-[1fr] group-hover:opacity-100 group-focus-visible:grid-rows-[1fr] group-focus-visible:opacity-100 motion-reduce:transition-none">
                        <p className="min-h-0 pt-1.5 text-sm leading-relaxed text-muted-foreground">
                          {post.description}
                        </p>
                      </div>

                      {post.tags[0] ? (
                        <span className="col-start-3 row-start-1 text-xs text-muted-foreground/70 sm:text-right">
                          {post.tags[0]}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      )}
    </div>
  )
}

/**
 * The publication's one repeated detail: a hairline with the section name in
 * mono beside it, like a slug at the top of a printed section. Used twice.
 */
function SectionRule({ label, count }: { label: string; count?: string }) {
  return (
    <div className="mt-16 mb-6 flex items-baseline justify-between border-t border-[var(--line)] pt-3">
      <h2 className="text-xs font-medium text-muted-foreground">{label}</h2>
      {count ? (
        <span className="text-xs text-muted-foreground/70 tabular-nums">{count}</span>
      ) : null}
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
