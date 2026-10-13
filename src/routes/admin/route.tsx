/**
 * /admin layout — the shell every admin tab renders inside.
 *
 * A top-level route group, NOT under `(app)`: the admin area is deliberately
 * separate from the product chrome, so it gets its own sidebar (AdminSidebar)
 * and no chat/thread/command-bar machinery. It also stays out of the normal nav
 * graph, so the only way in is a hand-typed URL.
 *
 * ── WHY THERE IS NO `beforeLoad` GUARD HERE ──
 *
 * This project runs `spa: { enabled: true }`, so there is no server render:
 * `beforeLoad` runs in the BROWSER. The user store starts as
 * `{ user: null, loading: true }` and only kicks off `fetchUser()` async, so a
 * `beforeLoad` that reads the store immediately sees `user === null` and
 * redirects — bouncing the admin out before their session has arrived.
 *
 * So the check waits for the session to settle instead (see `AdminGate`). This
 * is a UI convenience ONLY: every data read re-checks the session server-side
 * via `assertAdmin()` in `#/lib/admin-server`, so a bypassed redirect gets an
 * empty screen, never data.
 */
import { createFileRoute, Outlet } from '@tanstack/react-router'
import { Loader2Icon, ShieldAlertIcon } from 'lucide-react'
import { AdminSidebar } from '#/components/admin-sidebar'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { isAdminEmail } from '#/lib/admin'
import { useUser } from '#/lib/use-user'

export const Route = createFileRoute('/admin')({
  component: AdminLayout,
})

function AdminLayout() {
  return (
    <AdminGate>
      <SidebarProvider className="max-h-dvh overflow-hidden bg-background">
        <AdminSidebar />
        <MobileSidebarTrigger />
        <SidebarInset className="min-h-0 overflow-y-auto">
          <div className="flex min-h-0 flex-1 flex-col">
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AdminGate>
  )
}

/**
 * Blocks the admin chrome until the session is known, then admits only admins.
 *
 * The three states are distinct on purpose — collapsing "still loading" into
 * "not an admin" is exactly what bounced the admin out.
 */
function AdminGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUser()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!user || user.anon || !isAdminEmail(user.email)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6">
        <div className="flex max-w-sm flex-col items-center gap-2.5 text-center">
          <ShieldAlertIcon className="size-6 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Admins only</h1>
          <p className="text-sm text-muted-foreground">
            You need an admin account to view this page.
          </p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}