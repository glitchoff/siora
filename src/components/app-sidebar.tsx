import { Link, useRouterState } from '@tanstack/react-router'
import {
  BotIcon,
  FilesIcon,
  MessagesSquareIcon,
  PencilIcon,
  PuzzleIcon,
  ScrollTextIcon,
  CalendarClockIcon,
} from '@animateicons/react/lucide'
import { lazy, Suspense, useCallback } from 'react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from '#/components/ui/sidebar'
import { SioraMark } from '#/components/siora-mark'
import { ThemeMenu } from '#/components/theme-menu'
import { SidebarAccount } from '#/components/sidebar/sidebar-account'
import { sidebarRowClasses } from '#/components/sidebar/row-classes'
import { ClickIcon } from '#/components/sidebar/click-icon'
import { isFeatureEnabled } from '#/lib/feature-flags'
import { useBilling, useUser } from '#/lib/use-user'
import { ZapIcon } from 'lucide-react'

// The thread list fetches + renders the user's full conversation history below
// the fold in the sidebar. It's not needed for the composer/chat to paint, so
// it's lazy-loaded to keep the initial /c/new and chat-page critical path lean.
const ThreadList = lazy(() =>
  import('#/components/chat/thread-list').then((m) => ({ default: m.ThreadList })),
)

const ThreadListSkeleton = () => (
  <div className="space-y-1.5 px-3 py-2">
    <div className="h-8 rounded-md bg-muted/40 animate-pulse" />
    <div className="h-8 rounded-md bg-muted/30 animate-pulse" />
    <div className="h-8 rounded-md bg-muted/40 animate-pulse" />
  </div>
)

const NAV_ITEMS = [
  { label: 'Chats', to: '/chats', icon: MessagesSquareIcon },
  { label: 'Files', to: '/files', icon: FilesIcon },
  ...(isFeatureEnabled('agents')
    ? [{ label: 'Agents', to: '/agents', icon: BotIcon }]
    : []),
  { label: 'Schedules', to: '/schedules', icon: CalendarClockIcon },
  { label: 'Apps', to: '/apps', icon: PuzzleIcon },
  { label: 'Skills', to: '/skills', icon: ScrollTextIcon },
] as const

/** Rows rendered in the sliding-pill menu. "New chat" is a value of the $id
 *  segment (`to="/c/$id"`, `params={{ id: "new" }}`), so it needs its own
 *  href helper rather than a plain route `to`. */
const NEW_CHAT_HREF = { to: '/c/$id', params: { id: 'new' } } as const

function isActivePath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function AppSidebar() {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { user } = useUser()
  const billing = useBilling()

  // Always show a billing link in the footer for signed-in users (guests get
  // the Sign-in CTA from SidebarAccount instead). Non-Pro users get "Upgrade
  // plan"; Pro users get "Manage subscription" — both go to /pricing, where
  // Pro users can open the billing portal.
  const onProPlan = !!billing?.plan && billing.plan.status === 'active'
  const showUpgrade = !!user && !user.anon
  const billingLabel = onProPlan ? 'Manage subscription' : 'Upgrade plan'

  const closeMobile = useCallback(() => {
    if (isMobile) setOpenMobile(false)
  }, [isMobile, setOpenMobile])

  const collapsed = state === 'collapsed' && !isMobile

  // Index of the active row (-1 when none, e.g. inside a thread). "New chat"
  // is row 0; the pages follow.
  const isNewChatActive = isActivePath(pathname, '/c/new')
  const pageIndex = NAV_ITEMS.findIndex((item) => isActivePath(pathname, item.to))
  const activeIndex = isNewChatActive ? 0 : pageIndex >= 0 ? pageIndex + 1 : -1

  // Row pitch for the sliding pill is driven entirely by CSS (--row-pitch on
  // the menu below): 3rem for the mobile h-11 rows, 2.5rem for the md h-9 rows,
  // 2.25rem collapsed. Keeping it in JS would need a matchMedia listener just
  // to duplicate a breakpoint the stylesheet already knows.

  return (
    <Sidebar collapsible="icon" variant="floating">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(120%_100%_at_50%_0%,color-mix(in_oklab,var(--lagoon)_10%,transparent),transparent_70%)]"
      />
      <SidebarHeader className="relative">
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="flex items-center gap-2 px-2 py-1 text-foreground transition-transform hover:scale-105 active:scale-95"
            >
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
            </button>
          ) : (
            <Link to="/c/$id" params={{ id: "new" }} onClick={closeMobile} className="flex items-center gap-2 px-2 py-1">
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
              <span className="truncate text-base font-semibold tracking-tight text-foreground">Siora AI</span>
            </Link>
          )}
          <div className="flex items-center gap-0.5 group-data-[collapsible=icon]:hidden">
            <ThemeMenu />
            <SidebarTrigger />
          </div>
        </div>
      </SidebarHeader>

      <SidebarSeparator className="mt-1.5" />

      <SidebarContent>
        <SidebarGroup className="py-2">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              <li className="relative">
                  {/* Sliding active indicator: moves to whichever nav row is
                      current. One pill behind the rows instead of per-row
                      backgrounds, so the highlight glides instead of jumping. */}
                  {activeIndex >= 0 && (
                    <div
                      aria-hidden
                      className={`absolute top-0 bg-gradient-to-b from-[var(--lagoon)]/15 to-[var(--lagoon)]/8 ring-1 ring-[var(--lagoon)]/25 shadow-[0_1px_0_var(--inset-glint)_inset] transition-transform duration-200 ease-out ${
                        collapsed
                          ? 'rounded-xl left-1/2 h-8 w-8'
                          : 'rounded-lg inset-x-0 h-11 md:h-9'
                      }`}
                      style={{
                        // Pitch is driven by CSS (--row-pitch) so the mobile
                        // h-11 rows and the desktop h-9 rows each land right.
                        transform: `${collapsed ? 'translateX(-50%) ' : ''}translateY(calc(${activeIndex} * var(--row-pitch, 2.5rem)))`,
                      }}
                    />
                  )}
                  <SidebarMenu className="gap-1 [--row-pitch:3rem] md:[--row-pitch:2.5rem] group-data-[collapsible=icon]:[--row-pitch:2.25rem] group-data-[collapsible=icon]:items-center">
                    {/* "New chat" — a nav row like the pages, not a solid CTA. */}
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        render={<Link to={NEW_CHAT_HREF.to} params={NEW_CHAT_HREF.params} onClick={closeMobile} />}
                        tooltip="New chat"
                        isActive={isNewChatActive}
                        className={sidebarRowClasses}
                      >
                        <ClickIcon icon={PencilIcon} size={17} duration={0.6} />
                        <span>New chat</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    {NAV_ITEMS.map((item) => (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton
                          render={<Link to={item.to} onClick={closeMobile} />}
                          tooltip={item.label}
                          className={sidebarRowClasses}
                        >
                          <ClickIcon icon={item.icon} size={17} duration={0.6} />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </li>
              <SidebarSeparator className="mt-2" />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <Suspense fallback={<ThreadListSkeleton />}>
          <ThreadList />
        </Suspense>
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
          {showUpgrade && (
            <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
              <SidebarMenuButton
                render={<Link to="/pricing" onClick={closeMobile} />}
                className="h-9 gap-2.5 rounded-xl border border-[var(--lagoon)]/25 bg-[var(--lagoon)]/10 px-2.5 text-[13px] font-semibold text-[var(--lagoon-deep)] transition-all hover:bg-[var(--lagoon)]/15"
              >
                <ZapIcon className="size-4" />
                <span>{billingLabel}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarAccount />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
