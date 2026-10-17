import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import { Toaster } from 'sonner'

import { ThemeProvider } from '#/components/theme-provider'
import { PostHogProvider } from '#/components/posthog-provider'
import { SignInModal } from '#/components/auth/signin-modal'
import { HapticsProvider } from '#/lib/use-haptics.tsx'
import { NotFoundPage } from '#/components/not-found'
import { site } from '#/lib/seo'
import appCss from '../styles.css?url'

const ICON_VERSION = 'v1'

const icon = (path: string) => `${path}?${ICON_VERSION}`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
      },
      {
        title: 'Siora AI',
      },
      { name: 'description', content: site.description },
      { property: 'og:title', content: site.title },
      {
        property: 'og:description',
        content: site.description,
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: site.name },
      { property: 'og:url', content: site.url },
      { property: 'og:image', content: `${site.url}/og/` },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:alt', content: 'Siora AI' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: site.title },
      { name: 'twitter:description', content: site.description },
      { name: 'twitter:image', content: `${site.url}/og/` },
      { name: 'twitter:site', content: '@abhayglitch' },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
      { rel: 'icon', href: icon('/favicon.svg'), type: 'image/svg+xml' },
      { rel: 'icon', href: icon('/favicon-48.png'), type: 'image/png', sizes: '48x48' },
      { rel: 'icon', href: icon('/favicon-32.png'), type: 'image/png', sizes: '32x32' },
      { rel: 'apple-touch-icon', href: icon('/apple-touch-icon.png'), sizes: '180x180' },
      { rel: 'manifest', href: icon('/site.webmanifest') },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFoundPage,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <PostHogProvider>
            <HapticsProvider>{children}</HapticsProvider>
          </PostHogProvider>
        </ThemeProvider>
        <Toaster position="top-center" />
        <SignInModal />
        <Scripts />
      </body>
    </html>
  )
}
