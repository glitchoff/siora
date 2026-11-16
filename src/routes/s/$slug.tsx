/**
 * /s/$slug — a published chat, read-only.
 *
 * Top-level on purpose: inside `(app)` it would inherit the sidebar, the
 * command bar and the layout's session gate, which blanks the outlet while
 * `loading` is true — a visitor with no session would get an empty page. Here
 * there is no composer mounted at all.
 *
 * The page has one action: Fork. There is no input, by design.
 *
 * ── Indexability ──
 *
 * The loader reads the snapshot on the SERVER, so this page is rendered to real
 * HTML and a crawler gets the text without running JS. `<Markify>` then
 * hydrates and renders it properly for humans. This is the only route with
 * `ssr: true`, which is why `spa` is disabled in vite.config.ts.
 */
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowUp, GitFork, Globe, Loader2 } from 'lucide-react'
import { Markify } from '#/components/markify/config'
import { Button } from '#/components/ui/button'
import { ForkDialog, type ForkOptions } from '#/components/chat/fork-dialog'
import { site } from '#/lib/seo'
import { canonicalUrl } from '#/lib/head'
import { useUser } from '#/lib/use-user'
import { toast } from 'sonner'

export const Route = createFileRoute('/s/$slug')({
  ssr: true,

  validateSearch: (search: Record<string, unknown>): { v?: number } => {
    const raw = Number(search.v)
    return Number.isInteger(raw) && raw > 0 ? { v: raw } : {}
  },

  loaderDeps: ({ search }) => ({ v: search.v }),

  loader: async ({ params, deps }) => {
    const { getSharedThread } = await import('#/lib/db/threads.ts')
    const thread = await getSharedThread(params.slug, deps.v)
    if (!thread) return { missing: true as const }

    const prompts = thread.messages.filter((m) => m.role === 'user')
    const firstUser = prompts[0]?.text ?? ''
    return {
      missing: false as const,
      slug: thread.slug,
      title: thread.title,
      publishedAt: thread.publishedAt.toISOString(),
      indexable: thread.indexable,
      version: thread.version,
      versions: thread.versions.map((v) => ({
        version: v.version,
        createdAt: v.createdAt.toISOString(),
        messageCount: v.messageCount,
      })),
      messages: thread.messages,
      description: firstUser.replace(/\s+/g, ' ').slice(0, 155),
      promptCount: prompts.length,
      replyCount: thread.messages.length - prompts.length,
    }
  },

  head: ({ loaderData }) => {
    if (!loaderData || loaderData.missing) {
      return {
        meta: [
          { title: `Chat not found — ${site.name}` },
          { name: 'robots', content: 'noindex,nofollow' },
        ],
      }
    }
    const canonical = canonicalUrl(`/s/${loaderData.slug}`)
    return {
      meta: [
        { title: `${loaderData.title} — ${site.name}` },
        { name: 'description', content: loaderData.description },
        { property: 'og:type', content: 'article' },
        { property: 'og:site_name', content: site.name },
        { property: 'og:url', content: canonical },
        { property: 'og:title', content: loaderData.title },
        { property: 'og:description', content: loaderData.description },
        {
          name: 'robots',
          content: loaderData.indexable ? 'index,follow' : 'noindex,nofollow',
        },
      ],
      links: [{ rel: 'canonical', href: canonical }],
      headers: {
        // A published snapshot is immutable, so it caches hard. The short
        // browser TTL is what makes a retract take effect promptly for someone
        // who already has the page open.
        'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800',
      },
    }
  },

  component: SharedThreadPage,
})

function SharedThreadPage() {
  const data = Route.useLoaderData()
  const { user } = useUser()
  const navigate = useNavigate()
  const [forkOpen, setForkOpen] = useState(false)
  const [forking, setForking] = useState(false)

  if (data.missing) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <ShareHeader />
        <main className="mx-auto w-full max-w-[68ch] px-6 pt-24">
          <h1 className="text-lg font-medium text-foreground">This chat is not available</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            The link may have been retracted, or it was never published.
          </p>
        </main>
      </div>
    )
  }

  const published = new Date(data.publishedAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  function openFork() {
    if (!user) {
      navigate({ to: '/login', search: { redirect: `/s/${data.slug}` } as never })
      return
    }
    setForkOpen(true)
  }

  async function doFork(options: ForkOptions) {
    setForking(true)
    try {
      const res = await fetch(`/api/share/${data.slug}/fork`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      })
      if (!res.ok) {
        toast.error(res.status === 401 ? 'Sign in to fork this chat' : 'Could not fork this chat')
        return
      }
      setForkOpen(false)
      navigate({ to: '/c/$id', params: { id: options.newThreadId } })
    } catch {
      toast.error('Could not fork this chat')
    } finally {
      setForking(false)
    }
  }

  const prompts = data.messages.filter((m) => m.role === 'user')

  return (
    <div className="min-h-dvh bg-background">
      <ShareHeader />

      <div className="mx-auto flex w-full max-w-[1080px] gap-12 px-6">
        {/* Contents rail. Wide screens only — below `xl` the transcript reads
            better alone, and the prompts are already visible inline. */}
        <aside className="sticky top-20 hidden h-fit w-[200px] shrink-0 pt-16 xl:block">
          <p className="font-mono text-[10px] tracking-wide text-muted-foreground">In this chat</p>
          <ol className="mt-3 flex flex-col gap-2.5 border-l border-border/50 pl-3">
            {prompts.map((p, i) => (
              <li key={p.id}>
                <a
                  href={`#p-${p.id}`}
                  className="line-clamp-2 text-[12px] leading-snug text-muted-foreground transition-colors hover:text-foreground"
                >
                  {i + 1}. {p.text.slice(0, 80)}
                </a>
              </li>
            ))}
          </ol>
          <div className="mt-6 border-t border-border/40 pt-4">
            <p className="font-mono text-[10px] text-muted-foreground">
              {data.promptCount} {data.promptCount === 1 ? 'prompt' : 'prompts'} ·{' '}
              {data.replyCount} {data.replyCount === 1 ? 'reply' : 'replies'}
            </p>
          </div>
        </aside>

        <main className="min-w-0 max-w-[68ch] flex-1 pb-32 pt-16">
          <header className="border-b border-border/40 pb-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[10px] tracking-wide text-muted-foreground">
              <span>Published {published}</span>
              {data.versions.length > 1 && (
                <>
                  <span aria-hidden>·</span>
                  <span className="flex items-center gap-1.5">
                    {data.versions.map((v) => (
                      <Link
                        key={v.version}
                        to="/s/$slug"
                        params={{ slug: data.slug }}
                        search={{ v: v.version }}
                        className="rounded px-1.5 py-0.5 transition-colors hover:bg-muted hover:text-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
                        data-active={v.version === data.version}
                        title={`${v.messageCount} messages`}
                      >
                        v{v.version}
                      </Link>
                    ))}
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-3 text-balance text-[26px] font-medium leading-[1.2] tracking-[-0.01em] text-foreground">
              {data.title}
            </h1>
            <p className="mt-3 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
              <span className="rounded bg-muted px-1.5 py-0.5">{data.slug}</span>
              <span aria-hidden>·</span>
              <span>sioralabs.com/s</span>
            </p>
          </header>

          <article className="mt-10 flex flex-col gap-10">
            {data.messages.map((m) =>
              m.role === 'user' ? (
                <div
                  key={m.id}
                  id={`p-${m.id}`}
                  className="scroll-mt-24 border-l-2 border-foreground/20 pl-4"
                >
                  <p className="mb-1.5 font-mono text-[10px] tracking-wide text-muted-foreground">
                    Prompt
                  </p>
                  <p className="whitespace-pre-wrap text-[15px] leading-[1.6] text-foreground">
                    {m.text}
                  </p>
                </div>
              ) : (
                <div key={m.id} className="text-[15px] leading-[1.7] text-foreground">
                  <Markify spacing="compact">{m.text}</Markify>
                </div>
              ),
            )}
          </article>

          <footer className="mt-16 border-t border-border/40 pt-8">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              This conversation was published from {site.name}. Forking copies it into your own
              threads, so you can pick it up where it left off.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button onClick={openFork} disabled={forking} className="h-9 gap-2 px-4">
                {forking ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <GitFork className="size-4" />
                )}
                Fork this chat
              </Button>
              <a
                href="#top"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowUp className="size-3.5" />
                Back to top
              </a>
            </div>
          </footer>
        </main>
      </div>

      {/* Sticky Fork, so the action is reachable at any point in a long
          transcript rather than only at the bottom. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-6 pb-6">
        <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-border/60 bg-background/85 py-1.5 pl-4 pr-1.5 shadow-sm backdrop-blur">
          <span className="hidden max-w-[240px] truncate font-mono text-[11px] text-muted-foreground sm:block">
            {data.title}
          </span>
          <Button size="sm" onClick={openFork} disabled={forking} className="h-8 gap-1.5 rounded-full px-3">
            {forking ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <GitFork className="size-3.5" />
            )}
            Fork
          </Button>
        </div>
      </div>

      <ForkDialog
        open={forkOpen}
        onOpenChange={setForkOpen}
        title={data.title}
        version={data.version}
        versions={data.versions}
        messages={data.messages}
        onFork={doFork}
      />
    </div>
  )
}

/**
 * Quiet chrome: the wordmark, then a way into the product.
 *
 * The globe is the only route from a shared page into Siora itself, so it is
 * present on every published page and labelled — an icon alone on a page a
 * stranger landed on is a guess, not an affordance.
 */
function ShareHeader() {
  return (
    <header
      id="top"
      className="sticky top-0 z-20 border-b border-border/40 bg-background/80 backdrop-blur"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1080px] items-center justify-between px-6">
        <Link to="/" className="text-[13px] font-medium tracking-tight text-foreground">
          {site.name}
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={`Open ${site.name}`}
        >
          <Globe className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">Open Siora</span>
        </Link>
      </div>
    </header>
  )
}
