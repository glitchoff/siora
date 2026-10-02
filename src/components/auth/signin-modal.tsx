import { useState } from 'react'
import { authClient } from '#/lib/auth-client'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { SioraMark } from '#/components/siora-mark'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'

/**
 * In-place sign-in. Callers open it through `useAuthModal.getState().open()` so a
 * user never loses their place in the app; `/login` stays the deep-link route.
 */
export function SignInModal() {
  const { isOpen, close } = useAuthModal()
  const [pending, setPending] = useState<'google' | 'github' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleSocialAuth(provider: 'google' | 'github') {
    try {
      setPending(provider)
      setError(null)
      await authClient.signIn.social({ provider, callbackURL: '/' })
    } catch {
      setError(`Failed to sign in with ${provider}`)
      setPending(null)
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) close()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-sm gap-0 rounded-3xl border-[var(--line)] bg-[var(--surface-strong)] p-0 backdrop-blur-xl"
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div className="absolute -top-20 -right-16 size-56 rounded-full bg-[var(--hero-a)] blur-3xl" />
          <div className="absolute -bottom-24 -left-16 size-56 rounded-full bg-[var(--hero-b)] blur-3xl" />
        </div>

        <DialogHeader className="relative items-center gap-3 px-6 pt-7 pb-2 text-center">
          <SioraMark className="h-7 w-auto text-[var(--lagoon)]" />
          <div className="space-y-1.5">
            <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
              Sign in to Siora
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Unlock persistent threads, unlimited chats, and your custom agents.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="relative flex flex-col gap-2.5 p-6 pt-4">
          <Button
            variant="outline"
            disabled={pending !== null}
            className="h-11 w-full gap-2.5 rounded-xl border-[var(--line)] font-medium transition-all duration-200 hover:bg-muted/70 hover:shadow-sm"
            onClick={() => void handleSocialAuth('google')}
          >
            <svg className="size-[18px] shrink-0" viewBox="0 0 24 24">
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
            <span className="shrink-0">
              {pending === 'google' ? 'Connecting…' : 'Continue with Google'}
            </span>
          </Button>

          <Button
            variant="outline"
            disabled={pending !== null}
            className="h-11 w-full gap-2.5 rounded-xl border-[var(--line)] font-medium transition-all duration-200 hover:bg-muted/70 hover:shadow-sm"
            onClick={() => void handleSocialAuth('github')}
          >
            <svg className="size-[18px] shrink-0" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 1.27a11 11 0 00-3.48 21.46c.55.09.73-.24.73-.53v-1.84c-3.03.66-3.67-1.46-3.67-1.46-.5-1.27-1.22-1.61-1.22-1.61-.98-.67.08-.66.08-.66 1.1.08 1.68 1.14 1.68 1.14.97 1.66 2.54 1.18 3.16.9.1-.72.39-1.22.7-1.5-2.42-.28-4.97-1.21-4.97-5.4 0-1.2.43-2.18 1.13-2.95-.12-.28-.49-1.4.11-2.9 0 0 .92-.3 3.03 1.13a10.48 10.48 0 015.5 0c2.1-1.43 3.02-1.13 3.02-1.13.6 1.5.23 2.62.11 2.9.7.77 1.13 1.75 1.13 2.95 0 4.2-2.56 5.12-4.98 5.39.39.34.74 1 .74 2.03v3.01c0 .3.18.63.74.52A11 11 0 0012 1.27z" />
            </svg>
            <span className="shrink-0">
              {pending === 'github' ? 'Connecting…' : 'Continue with GitHub'}
            </span>
          </Button>

          {error ? (
            <p className="pt-1 text-center text-xs text-destructive">{error}</p>
          ) : null}

          <p className="pt-1 text-center text-[11px] text-muted-foreground">
            Free to start. No credit card required.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}