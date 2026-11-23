import { Link, useRouterState } from '@tanstack/react-router'
import {
  BotIcon,
  CalendarClockIcon,
  FilesIcon,
  MessagesSquareIcon,
  NotebookTextIcon,
  PencilIcon,
  PuzzleIcon,
  ScrollTextIcon,
  ZapIcon,
} from 'lucide-react'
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
import { isFeatureEnabled } from '#/lib/feature-flags'
import { useSettingsStore } from '#/lib/stores/settings'
import { useBilling, useUser } from '#/lib/use-user'

// The thread list fetches + renders the user's full conversation history below
// the fold in the sidebar. It's not needed for the composer/chat to paint, so
// it's lazy-loaded to keep the initial /c/new and chat-page critical path lean.
const ThreadList = lazy(() =>
  import('#/components/chat/thread-list').then((m) => ({ default: m.ThreadList })),
)

/* Static blocks, not a pulse: the list is not live yet, so nothing should
   breathe. */
const ThreadListSkeleton = () => (
  <div className="space-y-2 px-3 py-2" aria-hidden>
    <div className="h-8 rounded-lg bg-muted/40" />
    <div className="h-8 rounded-lg bg-muted/30" />
    <div className="h-8 rounded-lg bg-muted/40" />
  </div>
)

const NAV_ITEMS = [
  { label: 'Chats', to: '/chats', icon: MessagesSquareIcon },
  { label: 'Notes', to: '/notes', icon: NotebookTextIcon },
  { label: 'Files', to: '/files', icon: FilesIcon },
  ...(isFeatureEnabled('agents')
    ? [{ label: 'Agents', to: '/agents', icon: BotIcon }]
    : []),
  { label: 'Schedules', to: '/schedules', icon: CalendarClockIcon },
  { label: 'Apps', to: '/apps', icon: PuzzleIcon },
  { label: 'Skills', to: '/skills', icon: ScrollTextIcon },
] as const

/** Rows rendered in the nav menu. "New chat" is a value of the $id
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

  // Which nav row is current. "New chat" is its own row; the pages follow.
  // Each row paints its own active tint via `data-active` (see row-classes),
  // so there is no separate sliding indicator to keep in sync.
  const isNewChatActive = isActivePath(pathname, '/c/new')

  // The background is the subject on the new-chat screen only; everywhere else
  // it is fading out behind a thread. So the rail only takes its colour there —
  // a thread keeps the neutral rail.
  const background = useSettingsStore((s) => s.background)
  const ambient = isNewChatActive && background !== 'none'

  return (
    <Sidebar collapsible="icon" variant="floating" ambient={ambient}>
      <SidebarHeader>
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-foreground transition-colors duration-150 hover:text-[var(--lagoon-deep)] focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none active:opacity-70"
            >
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
            </button>
          ) : (
            <Link
              to={NEW_CHAT_HREF.to}
              params={NEW_CHAT_HREF.params}
              onClick={closeMobile}
              className="flex items-center gap-2 px-2 py-2"
            >
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
              <span className="truncate text-base font-medium tracking-tight text-foreground">
                Siora AI
              </span>
            </Link>
          )}
          <div className="flex items-center gap-1 group-data-[collapsible=icon]:hidden">
            <ThemeMenu />
            <SidebarTrigger />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="py-2">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1 group-data-[collapsible=icon]:items-center">
              {/* "New chat" — a nav row like the pages, not a solid CTA. */}
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<Link to={NEW_CHAT_HREF.to} params={NEW_CHAT_HREF.params} onClick={closeMobile} />}
                  tooltip="New chat"
                  isActive={isNewChatActive}
                  className={sidebarRowClasses}
                >
                  <PencilIcon size={16} />
                  <span>New chat</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    render={<Link to={item.to} onClick={closeMobile} />}
                    tooltip={item.label}
                    isActive={isActivePath(pathname, item.to)}
                    className={sidebarRowClasses}
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="mx-2 my-2" />

        <Suspense fallback={<ThreadListSkeleton />}>
          <ThreadList />
        </Suspense>
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter className="pt-0">
        <SidebarMenu className="gap-1 group-data-[collapsible=icon]:items-center">
          {showUpgrade && (
            <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
              <SidebarMenuButton
                render={<Link to="/pricing" onClick={closeMobile} />}
                tooltip={billingLabel}
                className="h-9 gap-2 rounded-lg px-2.5 text-[13px] font-normal text-muted-foreground transition-colors duration-150 hover:bg-sidebar-hover hover:text-foreground"
              >
                <ZapIcon size={16} className="shrink-0" />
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
