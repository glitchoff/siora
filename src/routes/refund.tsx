import { createFileRoute, Link } from '@tanstack/react-router'
import { LegalLayout } from '#/components/site/legal-layout'
import { site } from '#/lib/seo'
import { pageHead } from '#/lib/head'
import { LegalBullets, LegalCard, LegalSection, LegalToc } from '#/components/site/legal-kit'

const LAST_UPDATED = 'October 25, 2026'

const TOC = [
  ['No Refunds', '#no-refunds'],
  ['Your Credits', '#your-credits'],
  ['Subscriptions', '#subscriptions'],
  ['Contact Us', '#contact-us'],
] as const

export const Route = createFileRoute('/refund')({
  head: () =>
    pageHead({
      path: '/refund',
      title: `Refund Policy - ${site.name}`,
      description: `${site.name} does not offer refunds. Credits you purchase stay on your balance and do not expire.`,
    }),
  component: () => (
    <LegalLayout>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
        <div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Refund Policy</h1>
          <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>
        </div>

        <LegalToc items={TOC} />

        <LegalSection id="no-refunds" title="No Refunds">
          <p>
            All payments on {site.name} are final. We do not offer refunds for credit purchases or
            subscriptions, including for unused credits, unused time in a billing period, or a
            change of mind.
          </p>
          <p>
            The reason is that a payment is committed downstream the moment it is made. Credits are
            paid to the model providers and the infrastructure behind them before your request runs,
            so that capacity cannot be recovered once it has been reserved.
          </p>
          <p>
            The only exception is a fault on our side. Where one of the following applies, we will
            correct the charge by restoring the credits or refunding the affected amount, whichever
            resolves it sooner.
          </p>
          <LegalBullets
            items={[
              'you were charged twice for the same purchase;',
              'you paid, but the credits never reached your balance;',
              'a request failed or errored and still used credits it should not have;',
              'a charge was taken in error because of a fault on our side.',
            ]}
          />
          <p>
            If you have any issue with a charge, contact us right away at{' '}
            <a
              href={`mailto:${site.email}`}
              className="font-medium text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              {site.email}
            </a>
            . Include the email on your account, the date and amount of the charge, and what went
            wrong, and we will look into it with you.
          </p>
        </LegalSection>

        <LegalSection id="your-credits" title="Your Credits">
          <p>
            Unused credits do not expire. They stay on your balance until you use them, so a purchase
            is never lost, only spent.
          </p>
        </LegalSection>

        <LegalSection id="subscriptions" title="Subscriptions">
          <p>
            You can cancel a Pro subscription at any time from the billing portal. Cancelling stops
            the next renewal, and you keep access until the end of the period you have already paid
            for.
          </p>
        </LegalSection>

        <LegalCard label="Your Statutory Rights">
          Nothing in this policy limits any right you have under the consumer law that applies where
          you live.
        </LegalCard>

        <LegalSection id="contact-us" title="Contact Us">
          <p>
            Billing questions go to{' '}
            <a
              href={`mailto:${site.email}`}
              className="font-medium text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              {site.email}
            </a>
            , or you can use the{' '}
            <Link
              to="/contact"
              className="font-medium text-[var(--lagoon-deep)] underline underline-offset-2"
            >
              contact page
            </Link>
            .
          </p>
        </LegalSection>
      </main>
    </LegalLayout>
  ),
})
