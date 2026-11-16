/**
 * Pricing: plan cards, credit top-up, comparison and FAQ.
 *
 * Client-only (`ssr: false`): the page's own copy is static and comes from
 * `lib/pricing-content.ts`, but the balance, plan badge and CTA state are
 * per-user and read after mount. Rendering it on the server would bake "Free
 * plan · 0 credits" into the prerendered HTML and serve it to everyone.
 *
 * Checkout and subscribe are plain `fetch` calls to the existing
 * `/api/billing/*` handlers, not server functions.
 *
 * Mobile: the comparison renders as one card per plan (a 3-column table at
 * 390px forces horizontal scrolling to answer the only question the table
 * exists to answer). Desktop keeps the table.
 */
import { createFileRoute, Link } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import {
  BadgeCheckIcon,
  CheckIcon,
  Loader2Icon,
  MinusIcon,
  WalletIcon,
} from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Badge } from '#/components/ui/badge'
import { CREDIT_PACKS } from '#/lib/billing/config'
import { useBilling, useUser, useUserStore, fetchUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useHapticMoment } from '#/lib/use-haptics'
import { cn } from '#/lib/utils'
import { pageHead } from '#/lib/head'
import { site } from '#/lib/seo'
import {
  COMPARISON_ROWS,
  FREE_DAILY_REQUESTS,
  FREE_MODEL_NAMES,
  PLAN_COLUMNS,
  PRO_MONTHLY_CREDITS,
  PRO_PRICE_LABEL,
} from '#/lib/pricing-content'

export const Route = createFileRoute('/(app)/pricing')({
  ssr: false,
  head: () =>
    pageHead({
      path: '/pricing',
      title: `Pricing - ${site.name}`,
      description: `${site.name} is free to start. Pro adds frontier models, scheduled agents, more uploads and monthly credits.`,
    }),
  component: PricingPage,
})

type Busy = 'plan' | 'buy' | null

function PricingPage() {
  const { user, loading: userLoading } = useUser()
  const billing = useBilling()
  const haptic = useHapticMoment()

  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)

  const isAnon = !!user?.anon
  const signedIn = !!user && !user.anon
  const credits = billing?.credits ?? 0
  const isPro = !!billing?.plan && billing.plan.status === 'active'

  // Checkout returns to `?subscribe=complete` (set in /api/billing/subscribe).
  // Nothing used to read it, so the page rendered whatever /api/me had said at
  // boot — and the Dodo webhook that writes the subscription row lands a moment
  // *after* the redirect. The result was paying, returning, and being shown
  // Free on both this page and in settings until a manual reload much later.
  //
  // Re-fetch on return, then poll briefly for the webhook. Stops as soon as the
  // plan appears, so a fast webhook costs one request.
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const isSubscribe = params.has('subscribe')
    const isTopUp = params.has('checkout')
    if (!isSubscribe && !isTopUp) return

    let cancelled = false
    setConfirming(true)
    const started = Date.now()
    // What "done" looks like: a plan for a subscription, a balance for a top-up.
    // Snapshot the balance first so a pre-existing balance is not mistaken for
    // the new one landing.
    const before = useUserStore.getState().billing?.credits ?? 0

    const tick = async () => {
      await fetchUser()
      if (cancelled) return
      const state = useUserStore.getState().billing
      const settled = isSubscribe
        ? state?.plan?.status === 'active'
        : (state?.credits ?? 0) > before
      // Give the webhook up to ~15s, then stop and let the user reload.
      if (settled || Date.now() - started > 15_000) {
        setConfirming(false)
        if (settled) {
          // Drop the marker so a refresh does not re-poll.
          params.delete('subscribe')
          params.delete('checkout')
          const qs = params.toString()
          window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
        }
        return
      }
      window.setTimeout(() => void tick(), 1500)
    }
    void tick()

    return () => {
      cancelled = true
    }
  }, [])

  const openAuth = useCallback(() => useAuthModal.getState().open(), [])

  /** POST to a billing endpoint and follow the returned checkout URL. */
  const startCheckout = useCallback(
    async (kind: Exclude<Busy, null>, path: string, body?: unknown) => {
      if (!signedIn) {
        openAuth()
        return
      }
      setBusy(kind)
      setError(null)
      try {
        const res = await fetch(path, {
          method: 'POST',
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        })
        const data = (await res.json()) as { checkoutUrl?: string; error?: string }
        if (!res.ok) {
          haptic('error')
          setError(data.error ?? 'Something went wrong. Please try again.')
          return
        }
        if (data.checkoutUrl) {
          haptic('success')
          window.location.href = data.checkoutUrl
        }
      } catch {
        haptic('error')
        setError('Something went wrong. Please try again.')
      } finally {
        setBusy(null)
      }
    },
    [signedIn, openAuth, haptic],
  )

  const buy = useCallback(
    (packKey: string) => {
      void startCheckout('buy', '/api/billing/checkout', { packKey })
    },
    [startCheckout],
  )

  const subscribe = useCallback(
    () => void startCheckout('plan', '/api/billing/subscribe'),
    [startCheckout],
  )

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-background">
      <div className="safe-b safe-x mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pt-6 pb-12 sm:px-6 sm:pt-10 [--safe-min:0.75rem]">
        <Header />

        {/* The webhook that grants a plan lands after the redirect home. Say so,
            rather than showing Free and letting the buyer wonder if it worked. */}
        {confirming && !isPro && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            Confirming your payment
          </div>
        )}

        <BalanceStrip
          credits={credits}
          isPro={isPro}
          loading={userLoading || !billing}
          isAnon={isAnon}
          onSignIn={openAuth}
        />

        {error && (
          <p
            role="alert"
            className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <PlanGrid
          isPro={isPro}
          isAnon={isAnon}
          signedIn={signedIn}
          busy={busy}
          onSubscribe={subscribe}
          onBuy={buy}
          onSignIn={openAuth}
        />

        <Comparison />

        <FaqSection />
      </div>
    </div>
  )
}

/* ── Header ── */

function Header() {
  return (
    <header className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">
        Simple pricing, no surprises
      </h1>
      <p className="max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
        One balance powers every model. Free to start. Add credits or
        subscribe when you need more.
      </p>
    </header>
  )
}

/* ── Balance ── */

function BalanceStrip({
  credits,
  isPro,
  loading,
  isAnon,
  onSignIn,
}: {
  credits: number
  isPro: boolean
  loading: boolean
  isAnon: boolean
  onSignIn: () => void
}) {
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-border/50 bg-card/60 p-4 shadow-sm backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-center gap-3.5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <WalletIcon className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Credit balance</p>
          <p className="text-2xl font-bold tabular-nums">
            {loading ? (
              <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-muted" />
            ) : (
              <>
                {credits.toLocaleString()}{' '}
                <span className="text-sm font-medium text-muted-foreground">credits</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {loading ? (
          <span className="h-7 w-24 animate-pulse rounded-full bg-muted" />
        ) : isPro ? (
          <Badge className="gap-1.5 bg-primary/10 px-3 py-1 text-primary [&>svg]:size-3.5">
            <BadgeCheckIcon />
            Pro plan
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1.5 px-3 py-1 text-muted-foreground">
            {isAnon ? 'Not signed in' : 'Free plan'}
          </Badge>
        )}
        {isAnon && !loading && (
          <Button variant="outline" size="sm" onClick={onSignIn}>
            Sign in
          </Button>
        )}
      </div>
    </section>
  )
}

/* ── Plan cards ── */

function PlanGrid(props: {
  isPro: boolean
  isAnon: boolean
  signedIn: boolean
  busy: Busy
  onSubscribe: () => void
  onBuy: (packKey: string) => void
  onSignIn: () => void
}) {
  const { isPro, isAnon, busy, onSubscribe, onBuy, onSignIn } = props

  return (
    <section
      aria-label="Plans"
      className="grid items-stretch gap-4 sm:gap-5 md:grid-cols-3"
    >
      {/* Free */}
      <PlanCard
        tag="Free"
        name="Standard"
        price="$0"
        period=""
        tagline="A taste of Siora, every day."
        accent="neutral"
        highlighted={!isPro}
        cta={
          isAnon ? (
            <Button className="w-full" variant="outline" onClick={onSignIn}>
              Get started
            </Button>
          ) : isPro ? (
            <StatusPill tone="muted" icon={<BadgeCheckIcon />}>
              Included with Pro
            </StatusPill>
          ) : (
            <StatusPill tone="success" icon={<BadgeCheckIcon />}>
              Your current plan
            </StatusPill>
          )
        }
        bullets={[
          `${FREE_DAILY_REQUESTS} free requests every day`,
          `${FREE_MODEL_NAMES} on the free tier`,
          'No card required',
        ]}
      />

      {/* Pro */}
      <PlanCard
        tag="Pro"
        name="Professional"
        price={PRO_PRICE_LABEL}
        period="/ month"
        tagline={`${PRO_MONTHLY_CREDITS.toLocaleString()} credits every month, roll over forever.`}
        accent="brand"
        highlighted={isPro}
        popular
        cta={
          isPro ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => (window.location.href = '/api/billing/portal')}
            >
              Manage subscription
            </Button>
          ) : (
            <Button className="w-full" onClick={onSubscribe} disabled={busy === 'plan'}>
              {busy === 'plan' ? (
                <>
                  <Loader2Icon className="size-4 animate-spin" />
                  Opening…
                </>
              ) : isAnon ? (
                'Sign in to subscribe'
              ) : (
                'Subscribe to Pro'
              )}
            </Button>
          )
        }
        bullets={[
          `${PRO_MONTHLY_CREDITS.toLocaleString()} credits added every month`,
          'Auto-renew, credits land automatically',
          'Unused credits roll over, no cap',
        ]}
      />

      {/* Extra credits. Add-on for subscribers, not a way in. */}
      <PlanCard
        tag="Top-up"
        name="Extra credits"
        price=""
        period=""
        tagline="Extra credits when the monthly grant runs out."
        accent="neutral"
        highlighted={false}
        cta={
          isAnon ? (
            <Button className="w-full" variant="outline" onClick={onSignIn}>
              Sign in to buy
            </Button>
          ) : !isPro ? (
            <div className="space-y-2">
              <Button className="w-full" variant="outline" onClick={onSubscribe}>
                Subscribe to Pro first
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Extra credits are for Pro members
              </p>
            </div>
          ) : (
            <TopUpPicker busy={busy === 'buy'} onBuy={onBuy} />
          )
        }
        bullets={[
          'Pro members only',
          'Added on top of your monthly grant',
          'Credits never expire',
        ]}
      />
    </section>
  )
}

/**
 * Extra-credit picker.
 *
 * The choice is how many extra credits you need; the amount to pay follows
 * from that. Rows lead with credits, and the button spells out both, so there
 * is one number to read at the moment of paying.
 */
function TopUpPicker({
  busy,
  onBuy,
}: {
  busy: boolean
  onBuy: (packKey: string) => void
}) {
  const [selected, setSelected] = useState(CREDIT_PACKS[0]?.key ?? '')
  const pack = CREDIT_PACKS.find((p) => p.key === selected) ?? CREDIT_PACKS[0]

  if (!pack) return null

  return (
    <div className="space-y-2.5">
      <p className="text-[11px] font-medium text-muted-foreground">
        Extra credits needed
      </p>

      <div role="radiogroup" aria-label="Extra credits" className="space-y-2">
        {CREDIT_PACKS.map((p) => {
          const active = p.key === pack.key
          return (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelected(p.key)}
              className={cn(
                'flex h-11 w-full cursor-pointer items-center justify-between rounded-xl border px-3 transition-colors',
                active
                  ? 'border-primary/50 bg-primary/10'
                  : 'border-border/60 bg-background/60 hover:border-border hover:bg-muted/40',
              )}
            >
              <span
                className={cn(
                  'text-sm font-bold tabular-nums',
                  active ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {p.credits.toLocaleString()} credits
              </span>
              <span
                className={cn(
                  'text-xs tabular-nums',
                  active ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                ${p.dollars.toFixed(2)}
              </span>
            </button>
          )
        })}
      </div>

      <Button className="w-full" disabled={busy} onClick={() => onBuy(pack.key)}>
        {busy ? (
          <>
            <Loader2Icon className="size-4 animate-spin" />
            Opening…
          </>
        ) : (
          `Buy ${pack.credits.toLocaleString()} for $${pack.dollars.toFixed(2)}`
        )}
      </Button>
    </div>
  )
}

function PlanCard({
  tag,
  name,
  price,
  period,
  tagline,
  accent,
  highlighted,
  popular,
  cta,
  bullets,
}: {
  tag: string
  name: string
  price: string
  period: string
  tagline: string
  accent: 'neutral' | 'brand'
  highlighted: boolean
  popular?: boolean
  cta: React.ReactNode
  bullets: string[]
}) {
  const isBrand = accent === 'brand'

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-3xl border bg-card/60 p-5 shadow-sm backdrop-blur-xl transition-colors sm:p-6',
        isBrand
          ? 'border-primary/30 shadow-lg shadow-primary/5'
          : 'border-border/50',
        highlighted && 'ring-1 ring-primary/20',
      )}
    >
      {popular && (
        <span className="absolute top-0 right-0 rounded-bl-2xl bg-primary px-3 py-1 text-[10px] font-black tracking-wider text-primary-foreground uppercase">
          Most popular
        </span>
      )}

      <span
        className={cn(
          'text-[10px] font-bold tracking-wider uppercase',
          isBrand ? 'text-primary' : 'text-muted-foreground',
        )}
      >
        {tag}
      </span>
      <h2 className="mt-1 text-xl font-black">{name}</h2>
      <p className="mt-1 text-xs leading-relaxed text-pretty text-muted-foreground">
        {tagline}
      </p>

      {price && (
        <p className="mt-4 flex items-baseline gap-1">
          <span className="text-3xl font-black tabular-nums">{price}</span>
          {period && <span className="text-xs text-muted-foreground">{period}</span>}
        </p>
      )}

      <div className="mt-4">{cta}</div>

      <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/40 pt-4 text-xs text-muted-foreground">
        {bullets.map((b) => (
          <li key={b} className="flex items-start gap-2">
            <BadgeCheckIcon
              className={cn(
                'mt-px size-3.5 shrink-0',
                isBrand ? 'text-primary' : 'text-success',
              )}
            />
            <span className="text-pretty">{b}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function StatusPill({
  tone,
  icon,
  children,
}: {
  tone: 'success' | 'muted'
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold [&>svg]:size-3.5',
        tone === 'success'
          ? 'border-success/30 bg-success/10 text-success'
          : 'border-border/50 text-muted-foreground',
      )}
    >
      {icon}
      {children}
    </div>
  )
}

/* ── Comparison ── */

function Comparison() {
  return (
    <section aria-labelledby="comparison-heading">
      <h2
        id="comparison-heading"
        className="mb-4 text-center text-[10px] font-bold tracking-wider text-muted-foreground uppercase"
      >
        What each plan includes
      </h2>

      {/* Mobile: one card per plan. A 3-column table at 390px can only be read
          by scrolling sideways, which is the opposite of what it is for. */}
      <div className="grid gap-3 md:hidden">
        {PLAN_COLUMNS.map((col) => (
          <div
            key={col.key}
            className="rounded-2xl border border-border/50 bg-card/40 p-4"
          >
            <h3
              className={cn(
                'text-xs font-bold',
                col.key === 'pro' ? 'text-primary' : 'text-foreground',
              )}
            >
              {col.label}
            </h3>
            <dl className="mt-3 space-y-2">
              {COMPARISON_ROWS.map((row) => {
                const value = row[col.key]
                return (
                  <div
                    key={row.label}
                    className="flex items-baseline justify-between gap-3 text-xs"
                  >
                    <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
                    <dd
                      className={cn(
                        'min-w-0 text-right text-pretty',
                        col.key === 'pro'
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground',
                      )}
                    >
                      {value ?? <MinusIcon className="ml-auto size-3" />}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </div>
        ))}
      </div>

      {/* Desktop: the table. */}
      <div className="hidden overflow-hidden rounded-2xl border border-border/50 md:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border/40 bg-card/40">
              <th className="px-4 py-3 text-left text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Feature
              </th>
              {PLAN_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    'px-4 py-3 text-center text-[10px] font-bold tracking-wider uppercase',
                    col.key === 'pro' ? 'text-primary' : 'text-muted-foreground',
                  )}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.label} className="border-b border-border/20 last:border-0">
                <td className="px-4 py-2.5 font-medium text-muted-foreground">
                  {row.label}
                </td>
                {PLAN_COLUMNS.map((col) => {
                  const value = row[col.key]
                  return (
                    <td
                      key={col.key}
                      className={cn(
                        'px-4 py-2.5 text-center',
                        col.key === 'pro'
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground',
                      )}
                    >
                      {value ?? <MinusIcon className="mx-auto size-3" />}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-center text-[11px] text-pretty text-muted-foreground/80">
        *Usage-based. You only pay for what you use, drawn from your credit balance.
        Billing questions are handled by our{' '}
        <Link
          to="/refund"
          className="underline underline-offset-2 transition-colors hover:text-foreground"
        >
          billing team
        </Link>
        .
      </p>
    </section>
  )
}

/* ── FAQ ── */

const FAQS = [
  {
    q: 'How do credits work?',
    a: 'Every model call draws from your balance. Credits are the only currency, so there are no per-model prices to compare.',
  },
  {
    q: 'Can I buy extra credits?',
    a: 'Yes, if you are on Pro. Extra credits are an add-on for subscribers, not a separate plan. You buy them in fixed packs and they are added to your monthly grant.',
  },
  {
    q: 'Can I cancel anytime?',
    a: 'Yes. Manage or cancel your subscription from the billing portal. You keep access until the end of your billing period.',
  },
  {
    q: 'What happens to my credits if I subscribe to Pro?',
    a: 'They stack. Extra credits you bought sit in the same pool as your monthly grant, so nothing is lost when you subscribe or top up.',
  },
  {
    q: 'Do credits expire?',
    a: 'No. Credits stay on your balance until you use them, and Pro credits roll over with no cap.',
  },
  {
    q: 'What payment methods do you accept?',
    a: 'Cards and more, through our billing partner at checkout.',
  },
  {
    q: 'Can I get a refund?',
    a: 'Credits are reserved against the full output ceiling before each call runs, which is why an unused balance can look large. If you were charged unexpectedly, contact us early and we will look at it with you.',
  },
] as const

function FaqSection() {
  return (
    <section aria-labelledby="faq-heading" className="mx-auto w-full max-w-3xl">
      <h2
        id="faq-heading"
        className="mb-4 text-center text-[10px] font-bold tracking-wider text-muted-foreground uppercase"
      >
        Questions
      </h2>
      <div className="space-y-2">
        {FAQS.map((item) => (
          <details
            key={item.q}
            className="group rounded-2xl border border-border/50 bg-card/40 transition-colors open:bg-card/60"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold select-none">
              {item.q}
              <CheckIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-0 group-not-open:rotate-45" />
            </summary>
            <p className="px-4 pb-4 text-sm leading-relaxed text-pretty text-muted-foreground">
              {item.a}
            </p>
          </details>
        ))}
      </div>

      <p className="mt-4 text-center text-xs text-muted-foreground">
        Read the{' '}
        <Link
          to="/refund"
          className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
        >
          refund policy
        </Link>
        .
      </p>
    </section>
  )
}
