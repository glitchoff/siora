import { createFileRoute, Outlet } from '@tanstack/react-router'

/**
 * Layout for `/schedules` and `/schedules/new`.
 *
 * A parent route with an `Outlet` is required so `/schedules/new` has
 * somewhere to render — a leaf route's component renders no outlet. Same
 * pattern as `/(app)/agents/route.tsx`. No chrome of its own; the `(app)`
 * group above supplies the sidebar and inset.
 */
export const Route = createFileRoute('/(app)/schedules')({
  component: SchedulesLayout,
})

function SchedulesLayout() {
  return <Outlet />
}
