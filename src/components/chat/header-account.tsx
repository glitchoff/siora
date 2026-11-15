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
import { useSidebar } from '#/components/ui/sidebar'
import { GummyBearAvatar } from '#/components/chat/gummy-bear-avatar'

/**
 * The account control, in the mobile chat header.
 *
 * On mobile the sidebar is a sheet, so its footer account row is unreachable
 * until you open it. This renders the same menu — avatar when signed in, a
 * sign-in button when anonymous — at the size of the header's other control
 * (32px), so the bar reads as two quiet buttons around the title.
 *
 * Keep the menu items in step with `sidebar-account.tsx`: one account menu in
 * the product, shown in two places.
 */
export function HeaderAccount() {
  const { user, loading } = useUser()
  const navigate = useNavigate()
  const { setOpenMobile } = useSidebar()
  const billing = useBilling()
  const [avatarBroken, setAvatarBroken] = useState(false)
  const [dicebearBroken, setDicebearBroken] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  // One source of truth for the override: settings → Privacy writes the store,
  // so the header follows without a reload or a second storage read.
  const avatarMode = useUserStore((s) => s.avatarMode)
  const avatarUrl = useUserStore((s) => s.avatarUrl)
  const avatarBlobUrl = useUserStore((s) => s.avatarBlobUrl)

  /* A new image URL deserves a fresh attempt at each fallback tier. */
  useEffect(() => {
    setAvatarBroken(false)
    setDicebearBroken(false)
  }, [user?.image, user?.name, user?.email, avatarMode, avatarUrl, avatarBlobUrl])

  const avatarSeed = useMemo(
    () => Math.random().toString(36).slice(2, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id ?? user?.email],
  )
  const dicebearUrl = `https://api.dicebear.com/10.x/initial-face/svg?seed=${encodeURIComponent(
    `${user?.name ?? user?.email ?? 'guest'}-${avatarSeed}`,
  )}`

  const name = user?.name ?? user?.email ?? 'Account'
  const initial = name.trim().charAt(0).toUpperCase() || 'U'

  const go = (to: string) => {
    setOpenMobile(false)
    void navigate({ to })
  }

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await authClient.signOut({
        fetchOptions: {
          onSuccess: () => useUserStore.getState().setUser(null),
        },
      })
      await fetchUser()
      toast.success('Signed out')
    } catch {
      toast.error('Could not sign out')
    } finally {
      setSigningOut(false)
    }
  }

  if (loading) {
    return (
      <div className="flex size-8 items-center justify-center" aria-hidden>
        <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (user?.anon) {
    return (
      <button
        type="button"
        onClick={() => useAuthModal.getState().open()}
        aria-label="Sign in"
        className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-muted text-foreground transition-colors hover:bg-muted/70"
      >
        <UserRoundIcon className="size-4" />
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Account: ${name}`}
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <span className="relative size-6 shrink-0 overflow-hidden rounded-full bg-muted">
          {avatarMode === 'gummy' ? (
            <span className="flex size-full items-center justify-center text-foreground/70">
              <GummyBearAvatar className="size-full" />
            </span>
          ) : avatarMode === 'local' && avatarBlobUrl && !avatarBroken ? (
            <img
              src={avatarBlobUrl}
              alt=""
              className="size-full object-cover"
              onError={() => setAvatarBroken(true)}
            />
          ) : avatarMode === 'url' && avatarUrl && !avatarBroken ? (
            <img
              src={avatarUrl}
              alt=""
              className="size-full object-cover"
              onError={() => setAvatarBroken(true)}
            />
          ) : user?.image && !avatarBroken ? (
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
            <span className="flex size-full items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-[11px] font-medium text-[var(--lagoon-deep)]">
              {initial}
            </span>
          )}
        </span>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-2">
            <span className="truncate text-[13px] font-medium text-foreground">{name}</span>
            {user?.email ? (
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            ) : null}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => go('/settings')}>
          <SettingsIcon className="size-4" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/pricing')}>
          <ZapIcon className="size-4" />
          {billing?.plan && billing.plan.status === 'active' ? 'Manage subscription' : 'Upgrade plan'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/blog')}>
          <MegaphoneIcon className="size-4" />
          Blog
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/about')}>
          <InfoIcon className="size-4" />
          About Siora
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => go('/privacy')}>
          <ShieldCheckIcon className="size-4" />
          Privacy policy
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/terms')}>
          <FileTextIcon className="size-4" />
          Terms of service
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go('/contact')}>
          <InfoIcon className="size-4" />
          Contact
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
        >
          {signingOut ? (
            <Loader2Icon className="size-4 animate-spin" />
          ) : (
            <LogOutIcon className="size-4" />
          )}
          {signingOut ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
