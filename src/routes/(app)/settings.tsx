import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Loader2Icon, LogOutIcon } from 'lucide-react'
import { toast } from 'sonner'
import { authClient } from '#/lib/auth-client'
import { fetchUser, useUser, useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { THEMES, useTheme } from '#/components/theme-provider'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'

export const Route = createFileRoute('/(app)/settings')({
  component: SettingsPage,
})

function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="mb-6 text-sm text-muted-foreground">Manage your account and appearance.</p>
      <Tabs defaultValue="account">
        <TabsList>
          <TabsTrigger value="account">Account</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
        </TabsList>
        <TabsContent value="account">
          <AccountTab />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function AccountTab() {
  const { user, loading } = useUser()
  const [signingOut, setSigningOut] = useState(false)

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-6">
          <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Loading account…</span>
        </CardContent>
      </Card>
    )
  }

  if (!user || user.anon) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
          <p className="text-sm text-foreground/85">You're browsing as a guest.</p>
          <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
        </CardContent>
      </Card>
    )
  }

  const name = user.name || user.email || 'Account'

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
    <Card>
      <CardContent className="py-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {user.image ? (
            <img src={user.image} alt="" className="size-16 rounded-full object-cover" />
          ) : (
            <span className="flex size-16 items-center justify-center rounded-full bg-[var(--lagoon)]/15 text-xl font-bold text-[var(--lagoon-deep)]">
              {name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate font-semibold">{name}</p>
              <Badge variant="secondary" className="uppercase">free</Badge>
            </div>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          </div>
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
      </CardContent>
    </Card>
  )
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme()

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {THEMES.map(t => {
        const active = theme === t.name
        return (
          <button
            key={t.name}
            type="button"
            onClick={() => setTheme(t.name)}
            className={`rounded-2xl border p-4 text-left transition-all ${
              active
                ? 'border-[var(--lagoon)] bg-[var(--lagoon)]/5 ring-2 ring-[var(--lagoon)]/30'
                : 'border-[var(--line)] hover:border-[var(--lagoon)]/40'
            }`}
          >
            <ThemePreview name={t.name} />
            <div className="mt-3 flex items-center justify-between">
              <span className="text-sm font-semibold">{t.label}</span>
              {active && <span className="text-[11px] font-medium text-[var(--lagoon-deep)]">Active</span>}
            </div>
          </button>
        )
      })}
    </div>
  )
}

function ThemePreview({ name }: { name: string }) {
  const isDark = name.includes('dark')
  const bg = isDark ? '#0c0c0e' : '#f8fafc'
  const surface = isDark ? '#17171a' : '#ffffff'
  const accent = isDark ? '#818cf8' : '#6366f1'
  const text = isDark ? '#f4f4f5' : '#1e293b'
  return (
    <div
      aria-hidden
      className="h-24 w-full overflow-hidden rounded-xl border border-[var(--line)]"
      style={{ background: bg }}
    >
      <div className="flex h-full flex-col gap-1.5 p-2.5">
        <div className="h-2.5 w-2/3 rounded-full" style={{ background: text, opacity: 0.85 }} />
        <div className="h-2 w-1/2 rounded-full" style={{ background: text, opacity: 0.35 }} />
        <div className="mt-auto flex gap-1.5">
          <div className="h-5 w-14 rounded-md" style={{ background: accent }} />
          <div className="h-5 w-14 rounded-md" style={{ background: surface, border: `1px solid ${text}22` }} />
        </div>
      </div>
    </div>
  )
}