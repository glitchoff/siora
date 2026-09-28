import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { Toaster } from 'sonner'

import { ThemeProvider } from '#/components/theme-provider'
import { PostHogProvider } from '#/components/posthog-provider'
import { HapticsProvider } from '#/lib/use-haptics.tsx'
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
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'Siora AI',
      },
      { property: 'og:title', content: 'Siora AI' },
      {
        property: 'og:description',
        content:
          'An agentic research engine that connects to your apps over MCP, runs code in isolated sandboxes, and switches between frontier models.',
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:image', content: icon('/og-mark.png') },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:image', content: icon('/og-mark.png') },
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
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
