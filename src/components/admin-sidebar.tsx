/**
 * Admin shell — navigation for /admin and friends.
 *
 * Separate from `AppSidebar` on purpose: the admin area is not the product, so it
 * gets its own chrome (its own header, its own rows) instead of the chat sidebar
 * with admin links mixed in. That also means no thread list, no command bar and
 * no "New chat" leaking into a page that is about looking at the database.
 *
 * Only admins ever render this — `/admin` gates on the session email before
 * mounting the layout, and every data route re-checks server-side.
 */
import { Link, useRouterState } from '@tanstack/react-router'
import { useCallback } from 'react'
import {
  CreditCardIcon,
  LayoutDashboardIcon,
  MailIcon,
  MessagesSquareIcon,
  MessageSquareIcon,
  NewspaperIcon,
  PaletteIcon,
  UsersIcon,
  ChartColumnIcon,
  FlaskConicalIcon,
} from 'lucide-react'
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
import { TestFilterSettings } from '#/components/admin-test-filter-settings'
import {
  sidebarRowActiveClasses,
  sidebarRowClasses,
} from '#/components/sidebar/row-classes'

const NAV_ITEMS = [
  { label: 'Overview', to: '/admin', icon: LayoutDashboardIcon },
  { label: 'Users', to: '/admin/users', icon: UsersIcon },
  { label: 'Usage', to: '/admin/usage', icon: ChartColumnIcon },
  { label: 'Subscriptions', to: '/admin/subscriptions', icon: CreditCardIcon },
  { label: 'Conversations', to: '/admin/conversations', icon: MessagesSquareIcon },
  { label: 'Blog', to: '/admin/blog', icon: NewspaperIcon },
  { label: 'Email', to: '/admin/email', icon: MailIcon },
  { label: 'Design', to: '/admin/design', icon: PaletteIcon },
  { label: 'Playground', to: '/admin/playground', icon: FlaskConicalIcon },
] as const

function isActivePath(pathname: string, to: string) {
  // `/admin` is the index: it must not light up for every child route, so it
  // matches only exactly, while the sections match their subtree.
  if (to === '/admin') return pathname === to
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function AdminSidebar() {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const collapsed = state === 'collapsed' && !isMobile

  const closeMobile = useCallback(() => {
    if (isMobile) setOpenMobile(false)
  }, [isMobile, setOpenMobile])

  return (
    <Sidebar collapsible="icon" variant="floating">
      <SidebarHeader className="relative">
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="flex items-center gap-2 px-2 py-1 transition-transform hover:scale-105 active:scale-95"
            >
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
            </button>
          ) : (
            <div className="flex items-center gap-2 px-2 py-1">
              <SioraMark className="h-9 w-auto shrink-0 text-[var(--lagoon)]" />
              <span className="truncate text-base font-semibold tracking-tight">
                Siora Admin
              </span>
            </div>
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
            <SidebarMenu className="gap-1 group-data-[collapsible=icon]:items-center">
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    render={<Link to={item.to} onClick={closeMobile} />}
                    tooltip={item.label}
                    isActive={isActivePath(pathname, item.to)}
                    className={
                      isActivePath(pathname, item.to)
                        ? `${sidebarRowClasses} ${sidebarRowActiveClasses}`
                        : sidebarRowClasses
                    }
                  >
                    <item.icon className="size-4" />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
          <SidebarMenuItem className="px-1 group-data-[collapsible=icon]:hidden">
            <TestFilterSettings />
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link to="/" onClick={closeMobile} />}
              tooltip="Back to app"
              className={sidebarRowClasses}
            >
              <MessageSquareIcon className="size-4" />
              <span>Back to app</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarAccount />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}