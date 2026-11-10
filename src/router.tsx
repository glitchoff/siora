import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    // Preloaded route data is reused for 10s. At 0 every intent preload
    // refetched, so hovering the sidebar (or tapping, which preloads then
    // navigates) paid for the same data twice and the second load often lost
    // the race to the first.
    defaultPreloadStaleTime: 10_000,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
