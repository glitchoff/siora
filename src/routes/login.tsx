import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { authClient } from '#/lib/auth-client'
import { fetchUser, useUser, useUserStore } from '#/lib/use-user'
import { Button } from '#/components/ui/button'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/login')({
  head: () => noindexHead('/login', 'Sign in - Siora'),
  component: LoginPage,
})

const valueProps = [
  {
    title: 'Research with receipts',
    desc: 'Live web + academic search that cites every claim.',
  },
  {
    title: 'Branch every reply',
    desc: 'Fork any answer and explore a different angle.',
  },
  {
    title: 'Agents for deep work',
    desc: 'Tutors, coaches, and specialists for research, study, and code.',
  },
]

function LoginPage() {
  const { user, loading } = useUser()
  const [pending, setPending] = useState<'google' | 'github' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleLogout() {
    await authClient.signOut({ fetchOptions: { onSuccess: () => useUserStore.getState().setUser(null) } })
    await fetchUser()
  }

  async function handleSocialAuth(provider: 'google' | 'github') {
    try {
      setPending(provider)
      setError(null)
      await authClient.signIn.social({ provider, callbackURL: '/c/new' })
    } catch {
      setError(`Failed to sign in with ${provider}`)
      setPending(null)
    }
  }

  const isBusy = pending !== null

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
      </div>
    )
  }

  if (user && !user.anon) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm">
          <div className="flex flex-col items-center gap-3 text-center">
            {user.image ? (
              <img src={user.image} alt="" className="h-14 w-14 rounded-full" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-xl font-semibold text-foreground">
                {user.name?.charAt(0).toUpperCase() || 'U'}
              </div>
            )}
            <div>
              <p className="font-semibold text-foreground">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
            </div>
            <Button
              variant="outline"
              className="w-full h-10 rounded-xl font-medium"
              onClick={() => void handleLogout()}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <div className="hidden lg:flex lg:w-1/2 xl:w-[55%] relative overflow-hidden bg-muted/40">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-[28rem] w-[28rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(74,44,214,0.18), transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute bottom-0 right-0 h-[32rem] w-[32rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(212,43,63,0.14), transparent 70%)' }}
        />
        <div className="relative z-10 flex flex-col justify-center px-16 xl:px-24 w-full">
          <div className="flex items-center gap-3 mb-10">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-foreground text-background text-xl font-bold">
              S
            </div>
            <span className="text-2xl font-semibold tracking-tight text-foreground">Siora</span>
          </div>

          <h2 className="text-4xl xl:text-5xl font-semibold tracking-tight max-w-md leading-[1.15] mb-6 text-foreground">
            Your agentic research engine.
          </h2>
          <p className="text-lg text-muted-foreground max-w-md mb-12">
            Ask anything. Siora searches the web, reads papers, runs code, and branches ideas so you never hit a dead end.
          </p>

          <div className="space-y-6 max-w-sm">
            {valueProps.map(({ title, desc }) => (
              <div key={title} className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background border border-border shadow-sm" />
                <div>
                  <p className="font-medium text-foreground">{title}</p>
                  <p className="text-sm text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 sm:px-12 bg-background">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex flex-col items-center gap-3 text-center lg:hidden">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Siora</h1>
            <p className="text-sm text-muted-foreground">Your agentic research engine.</p>
          </div>

          <div className="rounded-2xl border bg-card p-6 shadow-sm">
            <div className="space-y-1.5 text-center mb-5">
              <h1 className="text-xl font-semibold tracking-tight text-card-foreground">Sign in to Siora</h1>
              <p className="text-sm text-muted-foreground">Choose a provider to continue</p>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                variant="outline"
                className="w-full gap-2.5 h-11 rounded-xl font-medium"
                onClick={() => handleSocialAuth('google')}
                disabled={isBusy}
              >
                <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.85z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.85c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span className="shrink-0">{pending === 'google' ? 'Connecting…' : 'Continue with Google'}</span>
              </Button>

              <Button
                variant="outline"
                className="w-full gap-2.5 h-11 rounded-xl font-medium"
                onClick={() => handleSocialAuth('github')}
                disabled={isBusy}
              >
                <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 1.27a11 11 0 00-3.48 21.46c.55.09.73-.24.73-.53v-1.84c-3.03.66-3.67-1.46-3.67-1.46-.5-1.27-1.22-1.61-1.22-1.61-.98-.67.08-.66.08-.66 1.1.08 1.68 1.14 1.68 1.14.97 1.66 2.54 1.18 3.16.9.1-.72.39-1.22.7-1.5-2.42-.28-4.97-1.21-4.97-5.4 0-1.2.43-2.18 1.13-2.95-.12-.28-.49-1.4.11-2.9 0 0 .92-.3 3.03 1.13a10.48 10.48 0 015.5 0c2.1-1.43 3.02-1.13 3.02-1.13.6 1.5.23 2.62.11 2.9.7.77 1.13 1.75 1.13 2.95 0 4.2-2.56 5.12-4.98 5.39.39.34.74 1 .74 2.03v3.01c0 .3.18.63.74.52A11 11 0 0012 1.27z" />
                </svg>
                <span className="shrink-0">{pending === 'github' ? 'Connecting…' : 'Continue with GitHub'}</span>
              </Button>
            </div>

            {error && <p className="mt-3 text-center text-xs text-destructive">{error}</p>}

            <p className="mt-5 text-center text-xs text-muted-foreground">Free to start. No credit card required.</p>
          </div>

          <footer className="w-full text-center text-[11px] text-muted-foreground space-y-2">
            <p>© {new Date().getFullYear()} Siora AI. All rights reserved.</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link to="/terms" className="hover:underline">
                Terms
              </Link>
              <span className="text-border">|</span>
              <Link to="/privacy" className="hover:underline">
                Privacy
              </Link>
              <span className="text-border">|</span>
              <Link to="/refund" className="hover:underline">
                Refund Policy
              </Link>
              <span className="text-border">|</span>
              <Link to="/contact" className="hover:underline">
                Contact
              </Link>
            </div>
          </footer>
        </div>
      </div>
    </div>
  )
}
