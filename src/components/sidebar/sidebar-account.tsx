import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  FileTextIcon,
  InfoIcon,
  Loader2Icon,
  LogOutIcon,
  MegaphoneIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UserRoundIcon,
  ZapIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { authClient } from '#/lib/auth-client'
import { fetchUser, useBilling, useUser, useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { SidebarMenuButton, useSidebar } from '#/components/ui/sidebar'

/**
 * Footer account row. Opens a menu rather than navigating on click — the row is
 * the only always-visible entry point to sign out, and to the legal/about pages.
 */
export function SidebarAccount() {
  const { user, loading } = useUser()
  const navigate = useNavigate()
  const { isMobile, setOpenMobile } = useSidebar()
  const billing = useBilling()
  const [avatarBroken, setAvatarBroken] = useState(false)
  const [dicebearBroken, setDicebearBroken] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  /* A new image URL deserves a fresh attempt at each fallback tier. */
  useEffect(() => {
    setAvatarBroken(false)
    setDicebearBroken(false)
  }, [user?.image, user?.name, user?.email])

  const avatarSeed = useMemo(
    () =>
      Math.random().toString(36).slice(2, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id ?? user?.email],
  )
  const dicebearUrl = `https://api.dicebear.com/10.x/initial-face/svg?seed=${encodeURIComponent(
    `${user?.name ?? user?.email ?? 'guest'}-${avatarSeed}`,
  )}`

  const name = user?.name ?? user?.email ?? 'Account'
  const initial = name.trim().charAt(0).toUpperCase() || 'U'

  const go = (to: string) => {
    if (isMobile) setOpenMobile(false)
    void navigate({ to })
  }

  async function handleSignOut() {
    setSigningOut(true)
    toast.info('Signing out…')
    try {
      await authClient.signOut({
        fetchOptions: {
          onSuccess: () => useUserStore.getState().setUser(null),
        },
      })
      await fetchUser()
      toast.success('Signed out')
    } catch {
      toast.error('Failed to sign out')
    } finally {
      setSigningOut(false)
    }
  }

  if (loading) {
    return (
      <SidebarMenuButton
        disabled
        className="h-10 w-full cursor-default gap-2.5 rounded-xl"
      >
        <Loader2Icon size={16} className="shrink-0 animate-spin" />
        <span className="text-[15px] text-muted-foreground">Account</span>
      </SidebarMenuButton>
    )
  }

  if (user?.anon) {
    return (
      <SidebarMenuButton
        onClick={() => useAuthModal.getState().open()}
        tooltip="Sign in"
        className="h-10 gap-2.5 rounded-xl bg-primary px-2.5 text-[15px] font-semibold text-primary-foreground shadow-xs transition-all duration-200 hover:bg-primary/90 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:text-sidebar-foreground group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none"
      >
        <UserRoundIcon className="shrink-0 group-data-[collapsible=icon]:text-sidebar-foreground" />
        <span className="group-data-[collapsible=icon]:hidden">Sign in</span>
      </SidebarMenuButton>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            tooltip={name}
            className="h-10 gap-2.5 rounded-xl px-2.5 transition-all active:scale-[0.98] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!"
          />
        }
      >
        <span className="relative size-6 shrink-0 overflow-hidden rounded-full bg-muted">
          {user?.image && !avatarBroken ? (
            <img
              src={user.image}
              alt=""
              className="size-full object-cover"
              onError={() => setAvatarBroken(true)}
            />
          ) : !dicebearBroken ? (
            <img
              src={dicebearUrl}
              alt=""
              className="size-full object-cover"
              onError={() => setDicebearBroken(true)}
            />
          ) : (
            <span className="flex size-full items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-[11px] font-bold text-[var(--lagoon-deep)]">
              {initial}
            </span>
          )}
        </span>
        <span className="truncate text-[15px] group-data-[collapsible=icon]:hidden">
          {name}
        </span>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align={isMobile ? 'center' : 'end'}
        side={isMobile ? 'top' : 'right'}
        sideOffset={isMobile ? 12 : 8}
        className="w-56 p-2"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-2">
            <span className="truncate text-sm font-medium text-foreground">{name}</span>
            {user?.email && (
              <span className="truncate text-xs font-normal text-muted-foreground">
                {user.email}
              </span>
            )}
          </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => go('/settings')}>
          <SettingsIcon size={15} className="mr-2" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/pricing')}>
          <ZapIcon size={15} className="mr-2" />
          {billing?.plan && billing.plan.status === 'active'
            ? 'Manage subscription'
            : 'Upgrade plan'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/blog')}>
          <MegaphoneIcon size={15} className="mr-2" />
          Blog
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/about')}>
          <InfoIcon size={15} className="mr-2" />
          About Siora
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => go('/privacy')}>
          <ShieldCheckIcon size={15} className="mr-2" />
          Privacy Policy
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/terms')}>
          <FileTextIcon size={15} className="mr-2" />
          Terms of Service
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/contact')}>
          <InfoIcon size={15} className="mr-2" />
          Contact
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
        >
          {signingOut ? (
            <Loader2Icon size={15} className="mr-2 animate-spin" />
          ) : (
            <LogOutIcon size={15} className="mr-2" />
          )}
          {signingOut ? 'Signing out…' : 'Sign out'}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}