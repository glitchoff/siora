import { createFileRoute, Outlet } from '@tanstack/react-router'

/**
 * Layout for `/apps` and `/apps/$slug`.
 *
 * The connector guides at `/apps/<slug>` need this to exist as a parent with an
 * `Outlet` — they cannot sit beside a leaf `apps.tsx`, because a child route
 * renders into its parent's outlet and a page component has nowhere to put it.
 *
 * Deliberately no chrome of its own: the `(app)` group layout above already
 * supplies the sidebar, the inset, and the keyboard/command-bar handlers.
 */
export const Route = createFileRoute('/(app)/apps')({
  component: AppsLayout,
})

function AppsLayout() {
  return <Outlet />
}