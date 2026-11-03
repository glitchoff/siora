import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Loader2Icon, LogOutIcon, ShieldCheckIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useUser, useUserStore, fetchUser } from '#/lib/use-user'
import { authClient } from '#/lib/auth-client'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { Button } from '#/components/ui/button'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'

/* Quiet text, not a pill: state is carried by the icon and one word. Colour
   only marks the case that needs attention. */
function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <ShieldCheckIcon className="size-3.5" />
      Verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs text-warning">
      <ShieldCheckIcon className="size-3.5" />
      Not verified
    </span>
  )
}

export function AccountTab() {
  const { user, loading } = useUser()
  const [signingOut, setSigningOut] = useState(false)

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-20">
        <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading account</p>
      </div>
    )
  }

  if (!user || user.anon) {
    return (
      <div className="flex flex-col items-center gap-4 py-20 text-center">
        <p className="text-sm text-foreground/85">
          You're browsing as a guest. Sign in to manage your account.
        </p>
        <Button onClick={() => useAuthModal.getState().open()}>Sign in</Button>
      </div>
    )
  }

  const name = user.name || user.email || 'Account'
  const memberSince = new Date(user.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await authClient.signOut({
        fetchOptions: { onSuccess: () => useUserStore.getState().setUser(null) },
      })
      await fetchUser()
      toast.success('Signed out')
    } catch {
      toast.error('Failed to sign out')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="Account"
        description="Your profile, plan and sign-in"
      />

      <SettingsCard
        title="Profile"
        contentClassName="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Name</span>
          <div className="flex min-w-0 items-center gap-2">
            {user.image ? (
              <img src={user.image} alt="" className="size-6 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                {name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="truncate text-sm text-foreground">{name}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Email</span>
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm text-foreground">{user.email}</span>
            <VerifiedBadge verified={user.emailVerified} />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Member since</span>
          <span className="text-sm text-foreground">{memberSince}</span>
        </div>

        <div className="flex flex-col gap-1 md:col-span-2">
          <span className="text-xs text-muted-foreground">Account ID</span>
          <span className="truncate font-mono text-xs text-muted-foreground select-all">
            {user.id}
          </span>
        </div>
      </SettingsCard>

      <SettingsCard title="Plan">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-foreground">Free</span>
          <Link
            to="/pricing"
            className="text-sm font-medium text-[var(--lagoon-deep)] transition-colors hover:underline"
          >
            Compare plans
          </Link>
        </div>
      </SettingsCard>

      <Button
        variant="outline"
        className="w-fit gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={signingOut}
        onClick={() => void handleSignOut()}
      >
        {signingOut
          ? <Loader2Icon className="size-4 animate-spin" />
          : <LogOutIcon className="size-4" />}
        Sign out
      </Button>
    </div>
  )
}