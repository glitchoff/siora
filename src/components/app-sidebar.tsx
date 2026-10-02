import { Link, useRouterState } from '@tanstack/react-router'
import {
  FilesIcon,
  MessagesSquareIcon,
  PencilIcon,
  PuzzleIcon,
  SettingsIcon,
  SparklesIcon,
  StoreIcon,
} from 'lucide-react'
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
import { sidebarRowActiveClasses, sidebarRowClasses } from '#/components/sidebar/row-classes'
import { ThreadList } from '#/components/chat/thread-list'

const NAV_ITEMS = [
  { label: 'Chats', to: '/chats', icon: MessagesSquareIcon },
  { label: 'Files', to: '/files', icon: FilesIcon },
  { label: 'Agents', to: '/agents', icon: SparklesIcon },
  { label: 'Apps', to: '/apps', icon: PuzzleIcon },
  { label: 'Skills', to: '/skills', icon: StoreIcon },
] as const

function isActivePath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function AppSidebar() {
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  const closeMobile = useCallback(() => {
    if (isMobile) setOpenMobile(false)
  }, [isMobile, setOpenMobile])

  const collapsed = state === 'collapsed' && !isMobile

  /* "/c/new" is a value of the $id segment, not a declared route, so it is
     addressed through the param rather than cast. */
  const newChatButton = (
    <Link
      to="/c/$id"
      params={{ id: "new" }}
      onClick={closeMobile}
      className="flex h-10 w-full items-center gap-2.5 rounded-lg bg-card px-3 text-[15px] font-semibold text-foreground ring-1 ring-border/80 shadow-xs transition-all duration-150 hover:bg-[var(--lagoon)]/10 active:scale-[0.98]"
    >
      <PencilIcon size={18} />
      <span>New chat</span>
    </Link>
  )

  return (
    <Sidebar collapsible="icon" className="group-data-[side=left]:border-r! group-data-[side=left]:border-[color-mix(in_oklab,var(--sea-ink-soft)_18%,transparent)]!">
      <SidebarHeader>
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
              <span className="truncate text-sm font-bold tracking-tight">Siora AI</span>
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
        <SidebarGroup className="py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
                {newChatButton}
              </SidebarMenuItem>
              <SidebarMenuItem className="hidden group-data-[collapsible=icon]:block">
                <SidebarMenuButton
                  render={<Link to="/c/$id" params={{ id: "new" }} onClick={closeMobile} />}
                  tooltip="New chat"
                  className="size-10 items-center justify-center gap-0 rounded-lg bg-card p-2 text-sidebar-foreground ring-1 ring-border/80 shadow-xs hover:bg-[var(--lagoon)]/10 hover:text-foreground"
                >
                  <PencilIcon size={18} />
                  <span>New chat</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    render={<Link to={item.to} onClick={closeMobile} />}
                    isActive={isActivePath(pathname, item.to)}
                    tooltip={item.label}
                    className={sidebarRowClasses}
                  >
                    <item.icon size={17} />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <ThreadList />
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link to="/settings" onClick={closeMobile} />}
              isActive={isActivePath(pathname, '/settings')}
              tooltip="Settings"
              className={`${sidebarRowClasses} ${isActivePath(pathname, '/settings') ? sidebarRowActiveClasses : ''}`}
              >
                <SettingsIcon size={17} />
              <span>Settings</span>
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
