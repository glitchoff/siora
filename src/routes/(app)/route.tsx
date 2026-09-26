import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AppSidebar } from '#/components/app-sidebar'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { NavigationHandler } from '#/components/navigation-handler'
import { useUser } from '#/lib/use-user'

export const Route = createFileRoute('/(app)')({
  component: AppGroupLayout,
})

function AppGroupLayout() {
  const { loading } = useUser()

  if (loading) {
    return <div className="min-h-screen bg-background" />
  }

  return (
    <SidebarProvider className="min-h-dvh">
      <NavigationHandler />
      <AppSidebar />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
