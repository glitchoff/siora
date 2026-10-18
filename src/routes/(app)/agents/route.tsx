import { createFileRoute, Outlet } from '@tanstack/react-router'

/**
 * Layout for `/agents` and `/agents/$agentId`.
 *
 * Mirrors `/apps`: a parent route with an `Outlet` is required so the detail
 * page (`$agentId`) has somewhere to render. A leaf route's component renders
 * no outlet, so without this the child falls back to the parent grid.
 *
 * Deliberately no chrome of its own — the `(app)` group layout above supplies
 * the sidebar, inset, and keyboard/command-bar handlers.
 */
export const Route = createFileRoute('/(app)/agents')({
  component: AgentsLayout,
})

function AgentsLayout() {
  return <Outlet />
}