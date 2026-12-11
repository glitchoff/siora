/**
 * /explore — directory of published chats.
 *
 * SSR like /s/$slug: the loader reads the DB on the server, so the full
 * listing (titles, snippets, category sections, links) is in the initial
 * HTML. One page linking every public /s/ page is also the internal-linking
 * surface that makes those pages discoverable — robots.txt allows /s/, but
 * nothing submits them to a sitemap.
 *
 * Only indexable publications appear (listPublications gates on it), so
 * opting a chat out of search opts it out of here too.
 */
import { createFileRoute, Link } from '@tanstack/react-router'
import { FileText, GitFork } from 'lucide-react'
import { site } from '#/lib/seo'
import { canonicalUrl } from '#/lib/head'
import {
  PUBLISH_CATEGORIES,
  categorizePublication,
  type PublishCategory,
} from '#/lib/publish-categories'

export const Route = createFileRoute('/explore')({
  ssr: true,

  loader: async () => {
    const { listPublications } = await import('#/lib/db/threads.ts')
    // Fail soft: this page is prerendered at build time, where Hyperdrive
    // DNS does not resolve (api.hyperdrive.local) — a throwing loader 500s
    // the prerender and kills the whole build (2026-12-11). At runtime the
    // DB is reachable and the directory is real; prerender just seeds an
    // empty shell that revalidates on request (Cache-Control above).
    const items = await listPublications().catch(() => [])
    const grouped = new Map<PublishCategory, typeof items>()
    for (const item of items) {
      const category = categorizePublication(item.title, item.snippet)
      const bucket = grouped.get(category) ?? []
      bucket.push(item)
      grouped.set(category, bucket)
    }
    return {
      total: items.length,
      sections: PUBLISH_CATEGORIES.filter((c) => grouped.has(c)).map((c) => ({
        category: c,
        items: grouped.get(c) ?? [],
      })),
    }
  },

  head: ({ loaderData }) => ({
    meta: [
      { title: `Explore published chats — ${site.name}` },
      {
        name: 'description',
        content: `Browse ${loaderData?.total ?? 0} public conversations and artifacts published from ${site.name}. Fork any of them into your own threads.`,
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: site.name },
      { property: 'og:url', content: canonicalUrl('/explore') },
      { property: 'og:title', content: `Explore published chats — ${site.name}` },
      { name: 'robots', content: 'index,follow' },
    ],
    links: [{ rel: 'canonical', href: canonicalUrl('/explore') }],
    headers: {
      // Short TTL: the prerendered shell is empty, the first runtime hits
      // replace it — don't let an empty shell cache for long.
      'Cache-Control': 'public, max-age=10, s-maxage=60, stale-while-revalidate=300',
    },
  }),

  component: ExplorePage,
})

function ExplorePage() {
  const data = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b border-border/40 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1080px] items-center justify-between px-6">
          <Link to="/" className="text-[13px] font-medium tracking-tight text-foreground">
            {site.name}
          </Link>
          <span className="font-mono text-[11px] text-muted-foreground">
            {data.total} published {data.total === 1 ? 'chat' : 'chats'}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1080px] px-6 pb-24 pt-14">
        <h1 className="text-balance text-[28px] font-medium leading-[1.2] tracking-[-0.01em] text-foreground">
          Explore published chats
        </h1>
        <p className="mt-3 max-w-[62ch] text-[14px] leading-relaxed text-muted-foreground">
          Public conversations and artifacts from {site.name}. Open one to read it, or fork
          it into your own threads and pick up where it left off.
        </p>

        {data.sections.length > 1 && (
          <nav aria-label="Categories" className="mt-8 flex flex-wrap gap-2">
            {data.sections.map((s) => (
              <a
                key={s.category}
                href={`#cat-${s.category.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}
                className="rounded-full border border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {s.category} · {s.items.length}
              </a>
            ))}
          </nav>
        )}

        {data.total === 0 ? (
          <p className="mt-16 text-[14px] text-muted-foreground">
            Nothing published yet. Be the first — publish a chat from the studio and it
            will appear here.
          </p>
        ) : (
          data.sections.map((section) => (
            <section
              key={section.category}
              id={`cat-${section.category.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`}
              className="mt-14 scroll-mt-24"
            >
              <h2 className="flex items-baseline gap-3 text-[15px] font-medium text-foreground">
                {section.category}
                <span className="font-mono text-[11px] font-normal text-muted-foreground">
                  {section.items.length}
                </span>
              </h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {section.items.map((item) => (
                  <Link
                    key={item.slug}
                    to="/s/$slug"
                    params={{ slug: item.slug }}
                    className="group flex flex-col rounded-xl border border-border/60 bg-muted/20 p-4 transition-colors hover:border-foreground/25 hover:bg-muted/40"
                  >
                    <span className="line-clamp-2 text-[14px] font-medium leading-snug text-foreground">
                      {item.title}
                    </span>
                    {item.snippet && (
                      <span className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                        {item.snippet}
                      </span>
                    )}
                    <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
                      <span>
                        {item.promptCount} {item.promptCount === 1 ? 'prompt' : 'prompts'} ·{' '}
                        {item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}
                      </span>
                      {item.hasArtifacts && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5">
                          <FileText className="size-3" aria-hidden /> artifacts
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <GitFork className="size-3" aria-hidden /> forkable
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}
      </main>
    </div>
  )
}
