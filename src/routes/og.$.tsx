import { createFileRoute } from '@tanstack/react-router'
import { ImageResponse } from 'takumi-js/response'
import { fontFromUrl } from 'takumi-js/helpers'
import markSvg from '../../public/siora-mark.svg?raw'
import geistWoff2 from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?inline'
import { OgHome } from '#/components/og/og-home'
import { OgPage } from '#/components/og/og-page'
import { OgApps } from '#/components/og/og-apps'
import { OgConnector } from '#/components/og/og-connector'
import {
  AUTH_LABELS,
  CATEGORIES,
  TRANSPORT_LABELS,
  getCatalogItem,
} from '#/lib/mcp/catalogue'

const MARK_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(markSvg)}`

const fonts = [fontFromUrl(geistWoff2)]

const PAGE_TITLES: Record<string, string> = {
  apps: 'Apps',
  privacy: 'Privacy',
  terms: 'Terms',
  contact: 'Contact',
  refund: 'Refunds',
  blog: 'Blog',
  pricing: 'Pricing',
}

export const Route = createFileRoute('/og/$')({
  server: {
    handlers: {
      GET({ request, params }) {
        const url = new URL(request.url)
        const path = params._splat?.replace(/\/+$/, '') ?? ''
        const title = url.searchParams.get('title') ?? PAGE_TITLES[path]

        // `/og/apps/<slug>` renders that connector's own card. Resolved from the
        // catalogue rather than a lookup table, so adding a catalogue entry is
        // all it takes to get a share image.
        if (path.startsWith('apps/')) {
          const item = getCatalogItem(path.slice('apps/'.length))
          if (item) {
            const categoryLabel =
              CATEGORIES.find(c => c.id === item.category)?.label ?? item.category
            return new ImageResponse(
              <OgConnector
                mark={MARK_DATA_URI}
                slug={item.id}
                name={item.name}
                title={url.searchParams.get('title') ?? `${item.name} MCP integration`}
                chips={[AUTH_LABELS[item.auth], categoryLabel, TRANSPORT_LABELS[item.transport]]}
              />,
              { width: 1200, height: 630, fonts, headers: OG_HEADERS },
            )
          }
        }

        const element =
          path === 'apps' ? (
            <OgApps mark={MARK_DATA_URI} title={title ?? 'Apps'} />
          ) : title ? (
            <OgPage mark={MARK_DATA_URI} title={title} />
          ) : (
            <OgHome mark={MARK_DATA_URI} />
          )

        return new ImageResponse(element, {
          width: 1200,
          height: 630,
          fonts,
          headers: OG_HEADERS,
        })
      },
    },
  },
})

const OG_HEADERS = {
  'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
} as const