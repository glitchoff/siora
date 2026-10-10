import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import { motion } from 'motion/react'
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
  // The new-chat screen has no thread yet, so there is no title to show and no
  // rename/export/delete to offer. Its own header (sources pill) takes that space.
  const isNewChat = location.pathname === '/c/new'
  // Connector guides are public marketing/SEO pages and read nothing from the
  // session. They live in this group so they keep the app chrome, but they must
  // NOT be blanked by the loading gate below -- during prerender there is no
  // session and `loading` never resolves, which would emit a correct <head>
  // wrapped around an empty <body> for all 76 of them.
  const isSessionFree = location.pathname.startsWith('/apps/')

  // Real threads wait for the session before rendering: ChatTitleBar branches on
  // `user` (plain pill vs. rename/export/delete menu), so painting early would
  // flash the wrong header. /c/new needs no session — it has no thread, no title
  // and no per-user data, so it renders immediately instead of blanking.
  if (loading && !isNewChat && !isSessionFree) {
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
        {!isNewChat && (
          <header
            className={cn(
              // Frosted on mobile, where the header floats over scrolling
              // transcript content; desktop keeps the softer wash it always had.
              'sticky top-0 z-30 flex items-center border-b border-border/40 bg-background/70 backdrop-blur-md backdrop-saturate-150 md:bg-background/80 md:backdrop-blur',
              isChatRoute ? 'h-11 pl-14 md:pl-0 md:h-auto md:block' : 'hidden',
            )}
          >
            <ChatTitleBar />
          </header>
        )}
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={cn(isChatRoute ? 'flex flex-1 flex-col min-h-0' : 'flex min-h-0 flex-1 flex-col pt-14 md:pt-0')}
        >
          <Outlet />
        </motion.div>
      </SidebarInset>
      <KeyboardShortcuts />
      <CommandBar />
    </SidebarProvider>
  )
}
