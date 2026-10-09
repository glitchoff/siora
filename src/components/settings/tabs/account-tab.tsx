import { useState } from 'react'
import { Loader2Icon, LogOutIcon, ShieldCheckIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useUser, useUserStore, fetchUser } from '#/lib/use-user'
import { authClient } from '#/lib/auth-client'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'

function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-0.5 rounded-full border border-success/20 bg-success/5 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-success shadow-sm">
      <ShieldCheckIcon className="size-3" />
      Verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 rounded-full border border-warning/20 bg-warning/5 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-warning shadow-sm">
      Pending
    </span>
  )
}

export function AccountTab() {
  const { user, loading } = useUser()
  const [signingOut, setSigningOut] = useState(false)

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-20">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Loading account details...</p>
      </div>
    )
  }

  if (!user || user.anon) {
    return (
      <div className="flex flex-col items-center gap-4 py-20 text-center">
        <p className="text-sm text-foreground/85">
          You're browsing as a guest. Sign in to manage your account.
        </p>
        <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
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
        description="Manage your personal profile and account details."
      />

      <SettingsCard
        title="Personal Profile"
        description="Your registered account identifier and credentials"
        contentClassName="grid grid-cols-1 gap-3 sm:gap-4 text-xs md:grid-cols-2"
      >
        <div className="flex flex-col gap-1 rounded-xl border border-[var(--line)]/40 bg-background/50 p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Full Name
          </span>
          <div className="flex items-center gap-2 min-w-0">
            {user.image ? (
              <img src={user.image} alt="" className="size-6 rounded-full object-cover" />
            ) : (
              <span className="flex size-6 items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-xs font-bold text-[var(--lagoon-deep)]">
                {name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="truncate text-sm font-semibold text-foreground">{name}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-[var(--line)]/40 bg-background/50 p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Email Address
          </span>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-sm font-semibold text-foreground">{user.email}</span>
            <VerifiedBadge verified={user.emailVerified} />
          </div>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-[var(--line)]/40 bg-background/50 p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Member Since
          </span>
          <span className="text-sm font-semibold text-foreground">{memberSince}</span>
        </div>

        <div className="flex flex-col gap-1 rounded-xl border border-[var(--line)]/40 bg-background/50 p-3 md:col-span-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Account ID
          </span>
          <span className="select-all truncate font-mono text-xs text-muted-foreground">
            {user.id}
          </span>
        </div>
      </SettingsCard>

      <SettingsCard title="Current Plan" description="Your active subscription tier">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)]/40 bg-background/50 p-3 sm:p-4">
          <Badge variant="secondary" className="uppercase">free tier</Badge>
          <span className="text-xs text-muted-foreground">
            Standard tier with base limit rates.
          </span>
        </div>
      </SettingsCard>

      <Button
        variant="outline"
        className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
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