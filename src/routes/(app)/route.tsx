import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import { cn } from '#/lib/utils'
import { AppSidebar } from '#/components/app-sidebar'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { NavigationHandler } from '#/components/navigation-handler'
import { KeyboardShortcuts } from '#/components/keyboard-shortcuts'
import { CommandBar } from '#/components/chat/composer-commands'
import { ChatTitleBar } from '#/components/chat/chat-title-bar'
import { useUser } from '#/lib/use-user'

export const Route = createFileRoute('/(app)')({
  component: AppGroupLayout,
})

function AppGroupLayout() {
  const { loading } = useUser()
  const location = useLocation()
  const isChatRoute = location.pathname.startsWith('/c/')

  if (loading) {
    return <div className="min-h-dvh bg-background" />
  }

  return (
    <SidebarProvider
      className={cn(
        'max-h-dvh overflow-hidden bg-background',
        // Chat routes are a fixed-viewport app: a definite height is what lets
        // the transcript and the file-preview pane each claim their own space
        // instead of collapsing to content height. Other routes still scroll.
        isChatRoute && 'h-dvh',
      )}
    >
      <NavigationHandler />
      <AppSidebar />
      <MobileSidebarTrigger />
      <SidebarInset className={cn('min-h-0 flex-col', isChatRoute ? 'overflow-hidden' : 'overflow-y-auto')}>
        <header
          className={cn(
            'sticky top-0 z-30 flex items-center border-b border-border/40 bg-background/80 backdrop-blur',
            isChatRoute ? 'h-11 pl-14 md:pl-0 md:h-auto md:block' : 'hidden',
          )}
        >
          <ChatTitleBar />
        </header>
        <div className={cn(isChatRoute ? 'flex flex-1 flex-col min-h-0' : 'pt-14 md:pt-0')}>
          <Outlet />
        </div>
      </SidebarInset>
      <KeyboardShortcuts />
      <CommandBar />
    </SidebarProvider>
  )
}
