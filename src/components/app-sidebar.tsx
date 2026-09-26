import { Link, useRouterState } from '@tanstack/react-router'
import {
  FilesIcon,
  MessagesSquareIcon,
  MessageCircleIcon,
  PencilIcon,
  PuzzleIcon,
  SettingsIcon,
  SparklesIcon,
  StoreIcon,
  UserRoundIcon,
} from 'lucide-react'
import { useCallback, useState } from 'react'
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
import { useUser } from '#/lib/use-user'

const NAV_ITEMS = [
  { label: 'Chats', to: '/chats', icon: MessagesSquareIcon },
  { label: 'Files', to: '/files', icon: FilesIcon },
  { label: 'Agents', to: '/agents', icon: SparklesIcon },
  { label: 'Apps', to: '/apps', icon: PuzzleIcon },
  { label: 'Skills', to: '/skills', icon: StoreIcon },
] as const

const navItemClasses =
  'h-9 gap-2.5 rounded-lg px-2.5 text-[15px] font-medium text-sidebar-foreground hover:bg-sidebar-accent/50 group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0 data-active:bg-[var(--lagoon)]/10 data-active:text-foreground'

function isActivePath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function AppSidebar() {
  const { user } = useUser()
  const { state, isMobile, setOpenMobile, toggleSidebar } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [avatarBroken, setAvatarBroken] = useState(false)

  const closeMobile = useCallback(() => {
    if (isMobile) setOpenMobile(false)
  }, [isMobile, setOpenMobile])

  const collapsed = state === 'collapsed' && !isMobile
  const label = user?.anon ? 'Sign in' : (user?.name ?? user?.email ?? 'Account')

  const newChatButton = (
    <Link
      to="/c/new"
      onClick={closeMobile}
      className="flex h-10 w-full items-center gap-2.5 rounded-lg bg-card px-3 text-[15px] font-semibold text-foreground ring-1 ring-border/80 shadow-xs transition-all duration-150 hover:bg-accent/50 active:scale-[0.98]"
    >
      <PencilIcon size={18} />
      <span>New chat</span>
    </Link>
  )

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="flex items-center gap-2 px-2 py-1 transition-transform hover:scale-105 active:scale-95"
            >
              <SioraMark className="h-7 w-auto text-[var(--lagoon)]" />
            </button>
          ) : (
            <Link to="/c/new" onClick={closeMobile} className="flex items-center gap-2 px-2 py-1">
              <SioraMark className="h-7 w-auto shrink-0 text-[var(--lagoon)]" />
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
                  render={<Link to="/c/new" onClick={closeMobile} />}
                  tooltip="New chat"
                  className="size-10 items-center justify-center gap-0 rounded-lg bg-card p-2 text-sidebar-foreground ring-1 ring-border/80 shadow-xs hover:bg-accent/50 hover:text-foreground"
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
                    className={navItemClasses}
                  >
                    <item.icon size={17} />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
          <SidebarGroupContent>
            <div className="px-2 pb-1 pt-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                <MessageCircleIcon size={15} />
                <span>Chats</span>
              </div>
            </div>
            <SidebarMenu>
              <SidebarMenuItem>
                <div className="px-2 py-6 text-center">
                  <p className="text-[13px] text-muted-foreground">No chats yet</p>
                  <p className="mt-1 text-[11px] text-muted-foreground/60">Start a new conversation</p>
                </div>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link to="/settings" onClick={closeMobile} />}
              isActive={isActivePath(pathname, '/settings')}
              tooltip="Settings"
              className="h-9 gap-2.5 rounded-lg px-2.5 text-[15px] font-medium active:scale-[0.98] transition-all data-active:bg-[var(--lagoon)]/10 data-active:text-foreground"
            >
              <SettingsIcon size={17} />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {user && (
            <SidebarMenuItem>
              {user.anon ? (
                <SidebarMenuButton
                  render={<Link to="/login" onClick={closeMobile} />}
                  tooltip="Sign in"
                  className="h-10 gap-2.5 rounded-lg bg-primary px-2.5 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:text-sidebar-foreground group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none"
                >
                  <UserRoundIcon className="group-data-[collapsible=icon]:text-sidebar-foreground" />
                  <span className="group-data-[collapsible=icon]:hidden">Sign in</span>
                </SidebarMenuButton>
              ) : (
                <SidebarMenuButton
                  render={<Link to="/settings" onClick={closeMobile} />}
                  tooltip={label}
                  className="h-10 gap-2.5 rounded-xl px-2.5 active:scale-[0.98] transition-all"
                >
                  {user.image && !avatarBroken ? (
                    <img
                      src={user.image}
                      alt=""
                      onError={() => setAvatarBroken(true)}
                      className="size-6 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-[11px] font-bold text-[var(--lagoon-deep)]">
                      {label.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="truncate text-[15px]">{label}</span>
                </SidebarMenuButton>
              )}
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
