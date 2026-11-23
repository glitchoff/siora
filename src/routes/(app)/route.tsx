import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import { cn } from '#/lib/utils'
import { AppSidebar } from '#/components/app-sidebar'
import { MobileSidebarTrigger } from '#/components/mobile-sidebar-trigger'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { NavigationHandler } from '#/components/navigation-handler'
import { KeyboardShortcuts } from '#/components/keyboard-shortcuts'
import { CommandBar } from '#/components/chat/composer-commands'
import { ChatTitleBar } from '#/components/chat/chat-title-bar'
import { HeaderAccount } from '#/components/chat/header-account'
import { useUser } from '#/lib/use-user'

export const Route = createFileRoute('/(app)')({
  component: AppGroupLayout,
})

function AppGroupLayout() {
  const { loading } = useUser()
  const location = useLocation()
  // Trailing slashes are real: `/c/new/` is a live URL (shared, bookmarked,
  // typed). Every layout decision below compares paths, so normalise once
  // rather than letting `/c/new/` fall through as if it were a thread — which
  // painted the "Untitled chat" pill on a screen that has no thread.
  const pathname = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname
  const isChatRoute = pathname.startsWith('/c/')
  // The new-chat screen has no thread yet, so there is no title to show and no
  // rename/export/delete to offer. Its own header (sources pill) takes that space.
  const isNewChat = pathname === '/c/new'
  // Connector guides are public marketing/SEO pages and read nothing from the
  // session. They live in this group so they keep the app chrome, but they must
  // NOT be blanked by the loading gate below -- during prerender there is no
  // session and `loading` never resolves, which would emit a correct <head>
  // wrapped around an empty <body> for all 76 of them.
  const isSessionFree = pathname.startsWith('/apps/') || pathname.startsWith('/agents') || pathname.startsWith('/notes')
  // Notes owns its whole surface: the library has its own header, and the
  // editor has a title bar with a back button. The floating sidebar trigger
  // would sit on top of the document, so it is suppressed here rather than
  // stacked. Desktop is unaffected (the trigger is `md:hidden`).
  const isNotesRoute = pathname === '/notes' || pathname.startsWith('/notes/')

  // Real threads wait for the session before rendering their *content*:
  // ChatTitleBar branches on `user` (plain pill vs. rename/export/delete menu),
  // so painting early would flash the wrong header. /c/new needs no session — it
  // has no thread, no title and no per-user data, so it renders immediately.
  //
  // The wait is applied to the outlet only, never to the layout. Returning early
  // here replaced the sidebar, header and command bar too, so every navigation
  // tore the whole chrome down and rebuilt it — which is what made moving
  // between pages feel like a reload rather than a content swap.
  const waitForSession = loading && !isNewChat && !isSessionFree

  // A note framed inside the chat pane must not draw the app shell. The pane is
  // already inside `(app)`, so rendering the sidebar, header and command bar
  // again produced a visibly duplicated sidebar and a second header inside the
  // iframe. `?embed=1` means "you are a document inside someone else's chrome".
  //
  // Read from the router's location, not `window`: this runs during SSR too, and
  // a `typeof window` branch would mismatch on hydration.
  if (new URLSearchParams(location.searchStr ?? '').get('embed') === '1') {
    return <Outlet />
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
      {/* Non-chat routes have no header, so the trigger floats over the page.
          Chat routes render it inside the header instead (below) — never both. */}
      {isNewChat || (!isChatRoute && !isNotesRoute) ? <MobileSidebarTrigger /> : null}
      <SidebarInset className={cn('min-h-0 flex-col', isChatRoute ? 'overflow-hidden' : 'overflow-y-auto')}>
        {!isNewChat && (
          <header
            className={cn(
              // Frosted on mobile, where the header floats over scrolling
              // transcript content; desktop keeps the softer wash it always had.
              'sticky top-0 z-30 flex items-center border-b border-border/40 bg-background/70 backdrop-blur-md backdrop-saturate-150 md:bg-background/80 md:backdrop-blur',
              // Clears the notch. `--safe-min: 0px` keeps the header exactly as
              // tall as it was on devices with no inset.
              'safe-t safe-x [--safe-min:0px]',
              isChatRoute ? 'h-11 gap-1 pr-1 pl-1' : 'hidden',
            )}
          >
            {/* The trigger sits *in* the bar, so the title starts on the same
                left edge as the button at every route. */}
            <MobileSidebarTrigger className="static shrink-0" />
            <ChatTitleBar />
            {/* On mobile the account lives in the sidebar footer, which is
                behind the sheet. This is the same control, so the menu is the
                one users already know. Desktop keeps it in the sidebar. */}
            <div className="shrink-0 pr-1 md:hidden">
              <HeaderAccount />
            </div>
          </header>
        )}
        <div className={cn(isChatRoute ? 'flex flex-1 flex-col min-h-0' : 'flex min-h-0 flex-1 flex-col pt-14 md:pt-0')}>
          {/* Same box the outlet would occupy, so the chrome does not jump
              when the session lands and the page swaps in. */}
          {waitForSession ? <div className="flex-1" /> : <Outlet />}
        </div>
      </SidebarInset>
      <KeyboardShortcuts />
      <CommandBar />
    </SidebarProvider>
  )
}
