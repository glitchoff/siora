import { createFileRoute, Link } from '@tanstack/react-router'
import { LegalLayout } from '#/components/site/legal-layout'
import { site } from '#/lib/seo'
import {
  LegalBullets,
  LegalCard,
  LegalSection,
  LegalToc,
} from '#/components/site/legal-kit'
import { CREDITS_PER_USD, MARKUP } from '#/lib/billing/config'
import { PRO_PRICE_LABEL } from '#/lib/pricing-content'

const LAST_UPDATED = 'October 24, 2026'

const MARKUP_PERCENT = Math.round((MARKUP - 1) * 100)

const TOC = [
  ['Overview', '#overview'],
  ['How Credits Work', '#how-credits-work'],
  ['Why Purchases Are Final', '#why-purchases-are-final'],
  ['If Something Went Wrong', '#if-something-went-wrong'],
  ['Subscriptions', '#subscriptions'],
  ['Chargebacks', '#chargebacks'],
  ['Contact Our Billing Team', '#contact-us'],
] as const

export const Route = createFileRoute('/refund')({
  head: () => ({
    meta: [
      { title: `Refund Policy - ${site.name}` },
      {
        name: 'description',
        content: `How credits, subscriptions and billing disputes are handled on ${site.name}.`,
      },
    ],
  }),
  component: RefundPage,
})

function RefundPage() {
  return (
    <LegalLayout>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
        <div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight">
            Refund Policy
          </h1>
          <p className="text-sm text-muted-foreground">
            Last updated: {LAST_UPDATED}
          </p>
        </div>

        <LegalToc items={TOC} />

        <LegalSection id="overview" title="Overview">
          <p>
            This policy explains how credit purchases and Pro subscriptions are
            handled on {site.name}, including when we can help and when we
            cannot.
          </p>
          <p>
            We want to be upfront about the shape of the service: usage on{' '}
            {site.name} is metered in credits, and credits are consumed the
            moment a model runs. That makes most purchases final. We would
            rather say so plainly here than surprise you at checkout.
          </p>
        </LegalSection>

        <LegalSection id="how-credits-work" title="How Credits Work">
          <p>
            Credits are the only currency on {site.name}. You top up a balance or
            receive an allowance from a subscription, and every model call draws
            from it.
          </p>
          <LegalBullets
            items={[
              `The rate is ${CREDITS_PER_USD} credits to $1.`,
              `Model calls are billed at the provider's cost plus a ${MARKUP_PERCENT}% platform fee.`,
              'Credits you buy do not expire. They stay on your balance until you use them.',
              'Credits granted by a Pro subscription are added monthly and roll over without a cap.',
            ]}
          />
          <p>
            Because your balance is a single pool, buying credits and being on
            Pro are independent. Neither replaces the other.
          </p>
        </LegalSection>

        <LegalSection id="why-purchases-are-final" title="Why Purchases Are Final">
          <p>
            When you run a request, we reserve capacity with the model providers
            behind it before the request runs. That reservation is paid for
            immediately, and we size and scale our own infrastructure around the
            usage you commit to. By the time a purchase is complete, the capacity
            it pays for has already been committed downstream.
          </p>
          <p>
            For that reason, credit purchases and subscription payments are
            generally non-refundable once the credits have been granted or the
            billing period has started.
          </p>
          <LegalCard label="What this means in practice">
            Unused credits stay yours and keep working. What we cannot do is
            convert them back into money, because the capacity they paid for is
            already allocated.
          </LegalCard>
        </LegalSection>

        <LegalSection id="if-something-went-wrong" title="If Something Went Wrong">
          <p>
            Billing problems are not something to shrug at. If a charge looks
            wrong, contact our billing team right away and we will look at it
            with you.
          </p>
          <LegalBullets
            items={[
              'You were charged twice for the same purchase.',
              'You were charged for credits that never appeared on your balance.',
              'A request failed or errored and still consumed credits it should not have.',
              'Your subscription renewed but you meant to cancel before the renewal date.',
              'Someone used your account without your permission.',
            ]}
          />
          <p>
            Speed matters here. The sooner we hear about it, the more we can do.
            Reports that arrive promptly, with the account email and the
            approximate date of the charge, are the easiest to resolve. We may ask
            for a receipt or transaction reference from our payment partner.
          </p>
          <p>
            Where the issue is on our side, we will usually correct it by
            restoring credits or refunding the affected amount. Where it is not,
            we will explain why.
          </p>
        </LegalSection>

        <LegalSection id="subscriptions" title="Subscriptions">
          <p>
            Pro is {PRO_PRICE_LABEL} per month and renews automatically until you
            cancel. You can cancel at any time from the billing portal; cancelling
            stops the next renewal and you keep access until the end of the
            current billing period.
          </p>
          <p>
            Partial months are not refunded, and we do not pro-rate a billing
            period. If you cancel after a renewal has already been charged, the
            cancellation applies to the following period.
          </p>
          <p>
            If a renewal caught you by surprise and you contact us shortly after
            it, we will look at it. This is a case-by-case decision, not an
            entitlement.
          </p>
        </LegalSection>

        <LegalSection id="chargebacks" title="Chargebacks">
          <p>
            If you believe a charge is wrong, please contact us before raising a
            dispute with your bank or card issuer. We can almost always resolve a
            billing problem faster than a chargeback can.
          </p>
          <p>
            An account with an open chargeback may be suspended while the dispute
            is investigated, since the balance and the payment are then in
            conflict. Once it is resolved we will restore access.
          </p>
        </LegalSection>

        <LegalSection id="contact-us" title="Contact Our Billing Team">
          <p>
            Billing questions, unexpected charges, or a refund request all go to
            the same place: our billing team. Email{' '}
            <a
              href={`mailto:${site.email}`}
              className="font-medium text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              {site.email}
            </a>
            , or use the{' '}
            <Link
              to="/contact"
              className="font-medium text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              contact page
            </Link>
            .
          </p>
          <p>
            Include the email on your account, the approximate date and amount of
            the charge, and what went wrong. We aim to reply within a few business
            days, and we would rather hear from you early than late.
          </p>
        </LegalSection>
      </main>
    </LegalLayout>
  )
}
