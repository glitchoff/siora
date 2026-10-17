import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import {
  BadgeCheckIcon,
  ChevronDownIcon,
  CoinsIcon,
  Loader2Icon,
  SparklesIcon,
  WalletIcon,
} from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Badge } from '#/components/ui/badge'
import { useBilling, useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { freeModels } from '#/lib/ai/model'

/** Human list of the free-tier models, e.g. "DeepSeek V4 Flash + GLM 5.3 Flash". */
const FREE_MODEL_NAMES = freeModels.map((m) => m.label).join(' + ')

export const Route = createFileRoute('/(app)/pricing')({
  component: PricingPage,
})

const MIN_PURCHASE_USD = 5
const CREDITS_PER_USD = 150

/** Quick top-up chips shown in the expanded PAYG card. */
const QUICK_AMOUNTS = [10, 25, 50]

function PricingPage() {
  const { user, loading: userLoading } = useUser()
  const billing = useBilling()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paygOpen, setPaygOpen] = useState(false)
  const [amount, setAmount] = useState('')

  const isAnon = !!user?.anon
  const signInPrompt = isAnon && !userLoading
  const credits = billing?.credits ?? 0
  const isPro = !!billing?.plan && billing.plan.status === 'active'

  function requireUser(): boolean {
    if (isAnon) {
      useAuthModal.getState().open()
      return false
    }
    return true
  }

  async function buy(amt?: number) {
    if (!requireUser()) return
    if (amt === undefined || !Number.isFinite(amt) || amt < MIN_PURCHASE_USD) {
      setError(`Minimum purchase is $${MIN_PURCHASE_USD}`)
      return
    }
    setBusy('buy')
    setError(null)
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt }),
      })
      const data = (await res.json()) as { checkoutUrl?: string; error?: string }
      if (!res.ok) {
        setError(data.error ?? 'Failed to start checkout')
        return
      }
      if (data.checkoutUrl) window.location.href = data.checkoutUrl
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function subscribe() {
    if (!requireUser()) return
    setBusy('plan')
    setError(null)
    try {
      const res = await fetch('/api/billing/subscribe', { method: 'POST' })
      const data = (await res.json()) as { checkoutUrl?: string; error?: string }
      if (!res.ok) {
        setError(data.error ?? 'Failed to start subscription')
        return
      }
      if (data.checkoutUrl) window.location.href = data.checkoutUrl
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const parsedAmount = Number(amount)
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= MIN_PURCHASE_USD

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-6 overflow-y-auto bg-background p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 sm:gap-8">
        {/* ── Header ── */}
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="bg-gradient-to-b from-foreground via-foreground to-muted-foreground bg-clip-text text-3xl font-extrabold tracking-tight text-transparent sm:text-4xl">
            Simple pricing, pay as you go
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Credits power every model call at your provider cost plus 7%. Free to
            start — buy credits or subscribe when you need more.
          </p>
        </div>

        {/* ── Balance strip ── */}
        <div className="flex flex-col gap-3 rounded-3xl border border-[var(--line)]/40 bg-[var(--surface)]/60 p-5 shadow-sm backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-[var(--lagoon)]/15 text-[var(--lagoon-deep)]">
              <WalletIcon className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Credit balance</p>
              <p className="text-2xl font-bold tabular-nums">
                {credits.toLocaleString()}{' '}
                <span className="text-sm font-medium text-muted-foreground">credits</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isPro ? (
              <Badge className="gap-1.5 bg-[var(--lagoon)]/10 px-3 py-1 text-[var(--lagoon-deep)] [&>svg]:size-3.5">
                <BadgeCheckIcon className="size-3.5" />
                Pro plan
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1.5 px-3 py-1 text-muted-foreground">
                <SparklesIcon className="size-3.5" />
                Free plan
              </Badge>
            )}
          </div>
        </div>

        {signInPrompt && (
          <p className="rounded-2xl border border-[var(--line)]/40 bg-[var(--surface)]/45 px-4 py-3 text-center text-sm text-muted-foreground">
            <button
              type="button"
              onClick={() => useAuthModal.getState().open()}
              className="font-semibold text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              Sign in
            </button>{' '}
            to buy credits and subscribe.
          </p>
        )}

        {error && (
          <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
            {error}
          </p>
        )}

        {/* ── Plan cards ── */}
        <div className="grid items-stretch gap-5 md:grid-cols-3">
          {/* Free */}
          <PlanCard
            tag="Free"
            name="Standard"
            price="$0"
            tagline="A taste of Siora, every day."
            accent="border"
            highlighted={!isPro}
            cta={
              isAnon ? (
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => useAuthModal.getState().open()}
                >
                  Get started
                </Button>
              ) : isPro ? (
                <div className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--line)]/50 px-3 py-2 text-xs font-semibold text-muted-foreground">
                  <BadgeCheckIcon className="size-3.5 text-[var(--success)]" />
                  Included with Pro
                </div>
              ) : (
                <div className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success)]/10 px-3 py-2 text-xs font-semibold text-[var(--success)]">
                  <BadgeCheckIcon className="size-3.5" />
                  Your current plan
                </div>
              )
            }
            bullets={[
              <>10 free requests every day</>,
              <>{FREE_MODEL_NAMES} available on the free tier</>,
              <>No card required</>,
            ]}
          />

          {/* Pro */}
          <PlanCard
            tag="Pro"
            name="Professional"
            price="$9.99"
            tagline="1,000 credits every month, roll over forever."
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
                <Button
                  className="w-full"
                  onClick={() => void subscribe()}
                  disabled={busy === 'plan'}
                >
                  {busy === 'plan' ? (
                    <>
                      <Loader2Icon className="size-4 animate-spin" />
                      Opening…
                    </>
                  ) : (
                    'Subscribe to Pro'
                  )}
                </Button>
              )
            }
            bullets={[
              <>1,000 credits added every month</>,
              <>Auto-renew — credits land automatically</>,
              <>Unused credits roll over, no cap</>,
            ]}
          />

          {/* PAYG — expands on demand */}
          <div
            className={`flex flex-col overflow-hidden rounded-3xl border bg-card/60 p-5 shadow-sm backdrop-blur-xl transition-all duration-300 sm:p-6 ${
              paygOpen
                ? 'border-[var(--lagoon)]/50 ring-2 ring-[var(--lagoon)]/15'
                : 'border-[var(--line)]/40 hover:border-[var(--lagoon)]/40'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--lagoon-deep)]">
                Pay as you go
              </span>
            </div>
            <h2 className="mt-1 flex items-center gap-2 text-xl font-black">
              <CoinsIcon className="size-4 text-[var(--lagoon-deep)]" />
              Buy credits
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Top up any amount. 150 credits = $1, charged on usage.
            </p>
            <div className="py-1.5">
              <span className="text-3xl font-black">${MIN_PURCHASE_USD}+</span>
              <span className="text-xs text-muted-foreground"> / any amount</span>
            </div>

            <button
              type="button"
              onClick={() => setPaygOpen((v) => !v)}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--lagoon-deep)] px-3 py-2 text-xs font-semibold text-white shadow-md transition-all hover:bg-[var(--lagoon)] active:scale-[0.98]"
            >
              {paygOpen ? 'Close' : 'Buy credits'}
              <ChevronDownIcon
                className={`size-4 transition-transform ${paygOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {/* Expandable body */}
            <div
              className={`grid transition-all duration-300 ease-out ${
                paygOpen ? 'mt-4 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="space-y-3 border-t border-[var(--line)]/40 pt-4">
                  <div className="flex flex-wrap gap-2">
                    {QUICK_AMOUNTS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => {
                          setAmount(String(a))
                          if (requireUser()) void buy(a)
                        }}
                        disabled={busy === 'buy'}
                        className="flex-1 rounded-lg border border-[var(--line)]/50 bg-[var(--surface)]/40 px-2 py-1.5 text-xs font-semibold text-foreground transition-all hover:border-[var(--lagoon)]/50 hover:bg-[var(--lagoon)]/5 disabled:opacity-50"
                      >
                        ${a}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">$</span>
                    <Input
                      type="number"
                      min={MIN_PURCHASE_USD}
                      step="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder={`${MIN_PURCHASE_USD}+`}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {validAmount
                      ? `≈ ${(parsedAmount * CREDITS_PER_USD).toLocaleString()} credits`
                      : `150 credits = $1 · min $${MIN_PURCHASE_USD}`}
                  </p>
                  <Button
                    className="w-full"
                    disabled={busy === 'buy' || !validAmount}
                    onClick={() => void buy(parsedAmount)}
                  >
                    {busy === 'buy' ? (
                      <>
                        <Loader2Icon className="size-4 animate-spin" />
                        Opening…
                      </>
                    ) : (
                      'Buy credits'
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Comparison table ── */}
        <div className="mt-2">
          <h3 className="mb-4 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            What each plan includes
          </h3>
          <div className="overflow-x-auto rounded-2xl border border-[var(--line)]/40">
            <table className="w-full min-w-[520px] text-xs">
              <thead>
                <tr className="border-b border-[var(--line)]/40 bg-card/40">
                  <th className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Feature
                  </th>
                  <th className="px-4 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Free
                  </th>
                  <th className="px-4 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-[var(--lagoon-deep)]">
                    Pro
                  </th>
                  <th className="px-4 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Pay as you go
                  </th>
                </tr>
              </thead>
              <tbody>
                <ComparisonRow label="Price" free="Free" pro="$9.99 / mo" payg="Any amount" />
                <ComparisonRow
                  label="Requests"
                  free="10 / day"
                  pro="1,000 credits / mo"
                  payg="Unlimited*"
                />
                <ComparisonRow
                  label="Models"
                  free={FREE_MODEL_NAMES}
                  pro="All models"
                  payg="All models"
                />
                <ComparisonRow
                  label="Billing"
                  free="—"
                  pro="Auto-renew"
                  payg="Pay per use"
                />
                <ComparisonRow label="Rollover" free="—" pro="Uncapped" payg="—" />
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-center text-[10px] text-muted-foreground/70">
            *Usage-based — you only pay for what you use, drawn from your credit
            balance.
          </p>
        </div>

        {/* ── FAQ ── */}
        <div className="mx-auto mt-2 w-full max-w-3xl">
          <h3 className="mb-4 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Questions
          </h3>
          <div className="space-y-2.5">
            <Faq q="How do credits work?">
              Every model call draws from your balance at your provider's cost
              plus a 7% markup. 150 credits = $1.
            </Faq>
            <Faq q="Can I cancel anytime?">
              Yes. Manage or cancel your subscription from the billing portal.
              You keep access until the end of your billing period.
            </Faq>
            <Faq q="What happens to my credits if I upgrade to Pro?">
              They stack. Buying credits and being on Pro are independent — your
              balance is a single pool.
            </Faq>
            <Faq q="What payment methods do you accept?">
              Cards and more, through our billing partner at checkout.
            </Faq>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Small building blocks ── */

function PlanCard({
  tag,
  name,
  price,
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
  tagline: string
  accent: 'border' | 'brand'
  highlighted: boolean
  popular?: boolean
  cta: React.ReactNode
  bullets: React.ReactNode[]
}) {
  const isBrand = accent === 'brand'
  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden rounded-3xl border bg-card/60 p-5 shadow-sm backdrop-blur-xl transition-all duration-300 hover:scale-[1.01] sm:p-6 ${
        isBrand
          ? 'border-[var(--lagoon)]/30 shadow-xl shadow-[var(--lagoon)]/5'
          : 'border-[var(--line)]/40 hover:border-[var(--line)]/60'
      } ${highlighted ? 'ring-1 ring-[var(--lagoon)]/20' : ''}`}
    >
      {popular && (
        <div className="absolute right-0 top-0 rounded-bl-2xl bg-[var(--lagoon-deep)] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-white shadow-sm">
          Most popular
        </div>
      )}
      <div>
        <span
          className={`text-[10px] font-bold uppercase tracking-wider ${
            isBrand ? 'text-[var(--lagoon-deep)]' : 'text-muted-foreground'
          }`}
        >
          {tag}
        </span>
        <h2 className="mt-1 text-xl font-black">{name}</h2>
        <p className="mt-1 min-h-[32px] text-[11px] leading-relaxed text-muted-foreground">
          {tagline}
        </p>
      </div>
      <div className="py-1.5">
        <span className="text-3xl font-black">{price}</span>
        <span className="ml-1 text-xs text-muted-foreground">/ month</span>
      </div>
      <div className="mt-1">{cta}</div>
      <div className="my-4 h-px bg-[var(--line)]/40" />
      <ul className="flex flex-1 flex-col gap-2.5 text-xs text-muted-foreground">
        {bullets.map((b, i) => (
          <li key={i} className="flex items-center gap-2">
            <BadgeCheckIcon
              className={`size-3.5 shrink-0 ${
                isBrand ? 'text-[var(--lagoon-deep)]' : 'text-[var(--success)]'
              }`}
            />
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ComparisonRow({
  label,
  free,
  pro,
  payg,
}: {
  label: string
  free: string
  pro: string
  payg: string
}) {
  return (
    <tr className="border-b border-[var(--line)]/20 last:border-0">
      <td className="px-4 py-2.5 font-medium text-muted-foreground">{label}</td>
      <td className="px-4 py-2.5 text-center text-muted-foreground">{free}</td>
      <td className="px-4 py-2.5 text-center font-medium text-foreground">{pro}</td>
      <td className="px-4 py-2.5 text-center text-muted-foreground">{payg}</td>
    </tr>
  )
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-[var(--line)]/40 bg-card/40 transition-colors open:bg-card/60">
      <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 px-4 py-3 text-xs font-semibold">
        {q}
        <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className="px-4 pb-3 text-xs leading-relaxed text-muted-foreground">{children}</div>
    </details>
  )
}