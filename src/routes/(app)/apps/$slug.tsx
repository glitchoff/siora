import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { Markify } from '#/components/markify/config'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { DocsOutline } from '#/components/docs-outline'
import { extractHeadings } from '#/lib/headings'
import { site } from '#/lib/seo'
import { canonicalUrl } from '#/lib/head'
import {
  AUTH_LABELS,
  CATEGORIES,
  TRANSPORT_LABELS,
  faviconUrl,
  getCatalogItem,
} from '#/lib/mcp/catalogue'
import { getConnectorGuide } from '#/lib/mcp-docs'
import { ConnectDialog } from '#/components/ai-elements/mcp/connect-dialog.tsx'
import { useMcpStore } from '#/lib/mcp/store'
import { useMemo, useState } from 'react'

export const Route = createFileRoute('/(app)/apps/$slug')({
  loader: ({ params }) => {
    const item = getCatalogItem(params.slug)
    if (!item) throw notFound()

    const guide = getConnectorGuide(item.id)
    const description = guide?.description || item.description
    const content = guide?.content ?? ''
    const title = `${item.name} MCP integration`

    return {
      item,
      description,
      content,
      headings: extractHeadings(content),
      meta: {
        title: `${title} - ${site.name}`,
        description,
        ogTitle: `${item.name} for ${site.name}`,
        ogDescription: description,
        ogImage: `${site.url}/og/apps/${item.id}`,
        canonical: canonicalUrl(`/apps/${item.id}`),
      },
      schema: {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: item.name,
        applicationCategory: CATEGORIES.find(c => c.id === item.category)?.label ?? 'AI Integration',
        description,
        url: `${site.url}/apps/${item.id}`,
        provider: {
          '@type': 'Organization',
          name: item.maintainer,
          url: item.maintainerUrl,
        },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
    }
  },
  head: ({ loaderData }) => {
    // The loader throws `notFound()` for an unknown slug, so `loaderData` is
    // typed optional. Fall back to the root defaults rather than dereferencing.
    const m = loaderData?.meta
    if (!m) return {}
    return {
      meta: [
        { title: m.title },
        { name: 'description', content: m.description },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: site.name },
        { property: 'og:url', content: m.canonical },
        { property: 'og:title', content: m.ogTitle },
        { property: 'og:description', content: m.ogDescription },
        { property: 'og:image', content: m.ogImage },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: m.ogTitle },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: m.ogTitle },
        { name: 'twitter:description', content: m.ogDescription },
        { name: 'twitter:image', content: m.ogImage },
      ],
      links: [{ rel: 'canonical', href: m.canonical }],
    }
  },
  component: ConnectorPage,
})

function ConnectorPage() {
  const { item, description, content, headings, schema } = Route.useLoaderData()
  const categoryLabel = CATEGORIES.find(c => c.id === item.category)?.label ?? item.category
  const servers = useMcpStore(s => s.servers)
  const server = useMemo(
    () => servers.find(s => s.catalogId === item.id) ?? null,
    [servers, item.id],
  )
  const [dialogOpen, setDialogOpen] = useState(false)

  const hasCredential =
    server != null && (server.authType !== 'oauth' || server.oauthConnected === true)
  const pending = server != null && server.authType === 'oauth' && server.oauthConnected !== true

  let hostname = item.url
  try {
    hostname = new URL(item.url).hostname
  } catch {
    /* keep the raw url */
  }

  const action = pending ? 'Authorize' : item.auth === 'oauth' ? 'Connect' : 'Add'

  return (
    <div className="relative overflow-x-clip">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[280px] bg-[radial-gradient(ellipse_at_top,_var(--hero-a),transparent_70%)]" />

      <div className="mx-auto grid max-w-7xl gap-x-10 px-4 pt-12 pb-24 sm:px-6 xl:grid-cols-[1fr_minmax(0,46rem)_1fr]">
        <div className="min-w-0 xl:col-start-2">
          <Button variant="ghost" size="sm" className="-ml-2 mb-8">
            <Link to="/apps" className="inline-flex items-center gap-2">
              <ArrowLeft className="size-4" />
              All apps
            </Link>
          </Button>

          <header className="space-y-5">
            <div className="flex items-start gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border bg-muted/50 p-2.5">
                <img
                  src={faviconUrl(item.url, 128)}
                  alt=""
                  className="size-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-3xl font-extrabold tracking-tight">{item.name}</h1>
                <p className="text-muted-foreground mt-1 text-sm">
                  by{' '}
                  <a
                    href={item.maintainerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    {item.maintainer}
                  </a>
                </p>
              </div>
              <div className="hidden shrink-0 sm:block">
                <Button
                  size="sm"
                  disabled={hasCredential}
                  onClick={() => setDialogOpen(true)}
                >
                  {hasCredential ? 'Connected ✓' : action}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="rounded-full font-normal">
                {AUTH_LABELS[item.auth]}
              </Badge>
              <Badge variant="outline" className="rounded-full font-normal">
                {TRANSPORT_LABELS[item.transport]}
              </Badge>
              <Badge variant="outline" className="rounded-full font-normal">
                {categoryLabel}
              </Badge>
              <span className="text-muted-foreground font-mono text-xs">{hostname}</span>
            </div>

            {description ? (
              <p className="text-muted-foreground text-lg leading-relaxed">
                {description}
              </p>
            ) : null}

            <div className="sm:hidden">
              <Button size="sm" disabled={hasCredential} onClick={() => setDialogOpen(true)}>
                {hasCredential ? 'Connected ✓' : action}
              </Button>
            </div>
          </header>

          <div className="mt-12">
            {content ? (
              <Markify>{content}</Markify>
            ) : (
              <NoGuideBody name={item.name} auth={item.auth} />
            )}
          </div>
        </div>

        <aside className="hidden xl:col-start-3 xl:block">
          {headings.length > 0 && (
            <div className="sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto pt-1 pr-2 pb-8 pl-3">
              <DocsOutline headings={headings} />
            </div>
          )}
        </aside>
      </div>

      <ConnectDialog item={item} server={server} open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  )
}

/**
 * Rendered for the connectors that do not have a hand-written guide yet. It
 * states what is actually true from the catalogue rather than inventing
 * capabilities, and points at the connect flow.
 */
function NoGuideBody({ name, auth }: { name: string; auth: string }) {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-lg font-semibold">How to connect {name}</h2>
        <ol className="text-muted-foreground list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>
            Hit <span className="text-foreground font-medium">Connect</span> to add {name} to your
            workspace.
          </li>
          {auth === 'oauth' && (
            <li>
              Authorize {name} through its OAuth flow. {name} shows you exactly what it grants,
              and you can revoke it from your {name} account at any time.
            </li>
          )}
          {auth === 'apikey' && (
            <li>
              Paste an API key issued by {name}. Siora stores it encrypted under a single master
              key and never sends it anywhere except {name}.
            </li>
          )}
          {auth === 'open' && (
            <li>No credentials needed — {name} connects immediately.</li>
          )}
          <li>
            Tools from {name} load on demand. Ask for what you need and Siora connects the server,
            calls it, and keeps it available for the rest of the thread.
          </li>
        </ol>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Why use this with Siora</h2>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Connecting {name} lets Siora read and act on your {name} data during a conversation
          instead of you copy-pasting between tabs. Credentials are encrypted at rest, every
          connector is toggleable per app, and you can disconnect it at any time — removing it
          deletes the stored credential.
        </p>
      </section>
    </div>
  )
}