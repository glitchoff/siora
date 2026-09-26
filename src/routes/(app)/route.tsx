import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AppSidebar } from '#/components/app-sidebar'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { useUser } from '#/lib/use-user'
import { Button } from '#/components/ui/button'

export const Route = createFileRoute('/(app)')({
  component: AppGroupLayout,
})

function AppGroupLayout() {
  const { loading, error } = useUser()

  if (loading) {
    return <div className="min-h-screen bg-background" />
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Retry
        </Button>
      </div>
    )
  }

  return (
    <SidebarProvider className="min-h-dvh">
      <AppSidebar />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
