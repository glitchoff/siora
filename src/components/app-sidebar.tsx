import { Link, useRouterState } from '@tanstack/react-router'
import {
  BotIcon,
  FilesIcon,
  MessagesSquareIcon,
  PencilIcon,
  PuzzleIcon,
  ScrollTextIcon,
} from '@animateicons/react/lucide'
import { useCallback } from 'react'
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
import { ThreadList } from '#/components/chat/thread-list'
import { isFeatureEnabled } from '#/lib/feature-flags'
import { useBilling, useUser } from '#/lib/use-user'
import { ZapIcon } from 'lucide-react'

const NAV_ITEMS = [
  { label: 'Chats', to: '/chats', icon: MessagesSquareIcon },
  { label: 'Files', to: '/files', icon: FilesIcon },
  ...(isFeatureEnabled('agents')
    ? [{ label: 'Agents', to: '/agents', icon: BotIcon }]
    : []),
  { label: 'Apps', to: '/apps', icon: PuzzleIcon },
  { label: 'Skills', to: '/skills', icon: ScrollTextIcon },
] as const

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

  // Index of the active top-level nav row (-1 when none, e.g. inside a thread).
  // Rows are h-9 (36px) with a 4px gap, so the pill translates 40px per row.
  const activeIndex = NAV_ITEMS.findIndex((item) => isActivePath(pathname, item.to))
  // Collapsed rows collapse to size-8 (32px) via the base `size-8!`, so the
  // pitch (row + 4px gap) and the pill geometry differ between the two modes.
  const rowPitch = collapsed ? 36 : 40

  /* Theme-consistent hover for the solid lagoon CTA: a bg tint (not a
     brightness filter, which washes out the white text), shadow stays put,
     and only bg + transform transition so the shadow doesn't animate. */
  const newChatHover =
    "shadow-md transition-all duration-150 hover:-translate-y-px hover:shadow-lg active:scale-[0.98]"

  /* "/c/new" is a value of the $id segment, not a declared route, so it is
     addressed through the param rather than cast. */
  const newChatButton = (
    <Link
      to="/c/$id"
      params={{ id: "new" }}
      onClick={closeMobile}
      className={`sidebar-new-chat flex h-10 w-full items-center gap-2.5 rounded-xl bg-[var(--lagoon)] px-3 text-[15px] font-semibold text-[var(--primary-foreground)] ${newChatHover}`}
    >
      <ClickIcon icon={PencilIcon} size={18} duration={0.6} />
      <span>New chat</span>
    </Link>
  )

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
              <SidebarMenuItem className="mt-1.5 group-data-[collapsible=icon]:hidden">
                {newChatButton}
              </SidebarMenuItem>
              <SidebarMenuItem className="hidden group-data-[collapsible=icon]:block">
                <SidebarMenuButton
                  render={<Link to="/c/$id" params={{ id: "new" }} onClick={closeMobile} />}
                  tooltip="New chat"
                  isActive={isActivePath(pathname, "/c/new")}
                  className={sidebarRowClasses}
                >
                  <ClickIcon icon={PencilIcon} size={18} duration={0.6} />
                  <span>New chat</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <li className="relative">
                  {/* Sliding active indicator: moves to whichever nav row is
                      current. One pill behind the rows instead of per-row
                      backgrounds, so the highlight glides instead of jumping. */}
                  {activeIndex >= 0 && (
                    <div
                      aria-hidden
                      className={`absolute top-0 rounded-xl bg-gradient-to-b from-[var(--lagoon)]/15 to-[var(--lagoon)]/8 ring-1 ring-[var(--lagoon)]/25 shadow-[0_1px_0_var(--inset-glint)_inset] transition-transform duration-200 ease-out ${
                        collapsed ? 'left-1/2 h-8 w-8' : 'inset-x-0 h-9'
                      }`}
                      style={{
                        transform: `${collapsed ? 'translateX(-50%) ' : ''}translateY(${activeIndex * rowPitch}px)`,
                      }}
                    />
                  )}
                  <SidebarMenu className="gap-1">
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

        <ThreadList />
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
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
