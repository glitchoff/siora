import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AppSidebar } from '#/components/app-sidebar'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { NavigationHandler } from '#/components/navigation-handler'
import { KeyboardShortcuts } from '#/components/keyboard-shortcuts'
import { CommandBar } from '#/components/chat/composer-commands'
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
    <SidebarProvider className="max-h-svh overflow-hidden bg-background">
      <NavigationHandler />
      <AppSidebar />
      <MobileSidebarTrigger />
      <SidebarInset className="min-h-0 overflow-y-auto">
        <Outlet />
      </SidebarInset>
      <KeyboardShortcuts />
      <CommandBar />
    </SidebarProvider>
  )
}
