import { createFileRoute } from '@tanstack/react-router'
import { LegalLayout } from '#/components/site/legal-layout'
import { site } from '#/lib/seo'
import { pageHead } from '#/lib/head'
import { LegalBullets, LegalCard, LegalSection, LegalToc } from '#/components/site/legal-kit'

const LAST_UPDATED = 'October 3, 2026'

const TOC = [
  ['Agreement to Terms', '#agreement-to-terms'],
  ['The Service', '#the-service'],
  ['Your Account', '#your-account'],
  ['Acceptable Use', '#acceptable-use'],
  ['Connected Apps & Agent Actions', '#connected-apps--agent-actions'],
  ['Subscriptions & Billing', '#subscriptions--billing'],
  ['Intellectual Property', '#intellectual-property'],
  ['Your Content', '#your-content'],
  ['Availability & Changes', '#availability--changes'],
  ['Disclaimer & Limitation of Liability', '#disclaimer--limitation-of-liability'],
  ['Termination', '#termination'],
  ['Governing Law', '#governing-law'],
  ['Changes to These Terms', '#changes-to-these-terms'],
  ['Contact Us', '#contact-us'],
] as const

export const Route = createFileRoute('/terms')({
  head: () =>
    pageHead({
      path: '/terms',
      title: `Terms & Conditions - ${site.name}`,
      description: `The terms of service for ${site.name} — accounts, acceptable use, connected apps, subscriptions, and liability.`,
    }),
  component: () => (
    <LegalLayout>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
        <div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Terms &amp; Conditions</h1>
          <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>
        </div>

        <LegalToc items={TOC} />

        <LegalSection id="agreement-to-terms" title="Agreement to Terms">
          <p>
            By accessing or using Siora AI (&ldquo;the Service&rdquo;), you agree to be bound by these
            Terms &amp; Conditions and our Privacy Policy. If you do not agree to all of these terms,
            you may not use the Service.
          </p>
        </LegalSection>

        <LegalSection id="the-service" title="The Service">
          <p>
            Siora AI is an agentic research engine that lets you converse with multiple AI models,
            run tools (web research, code, media, and more), upload files, and connect third-party
            apps so agents can act on your behalf. Features evolve over time, and we may add, change,
            or remove capabilities.
          </p>
        </LegalSection>

        <LegalSection id="your-account" title="Your Account">
          <p>
            You are responsible for maintaining the confidentiality of your account and for all
            activity that occurs under it. You must provide accurate sign-in information and
            promptly tell us about any unauthorized use. Accounts registered by automated means or in
            violation of these terms may be suspended.
          </p>
        </LegalSection>

        <LegalSection id="acceptable-use" title="Acceptable Use">
          <p>You agree not to use the Service to:</p>
          <LegalBullets
            items={[
              'break any applicable law or regulation, or infringe the rights of others;',
              'generate or distribute harmful, deceptive, abusive, or unlawful content;',
              'attempt to disrupt, overload, or reverse-engineer the Service, or bypass usage limits, rate limits, or access controls;',
              'resell or redistribute access to the Service or its outputs as a competing product without written permission;',
              'use agents to act on systems you have no authorization to access.',
            ]}
          />
          <p>
            We may suspend or terminate access for violations of this section, with notice where
            practical.
          </p>
        </LegalSection>

        <LegalSection id="connected-apps--agent-actions" title="Connected Apps & Agent Actions">
          <p>
            When you connect a third-party app (for example GitHub, Dropbox, or Slack), you
            authorize Siora to use the access you grant to perform actions you explicitly request
            through the Service. You are responsible for ensuring your connections and the actions
            you request are authorized. We are not responsible for the third-party apps themselves
            or how they process data under their own terms.
          </p>
        </LegalSection>

        <LegalSection id="subscriptions--billing" title="Subscriptions & Billing">
          <p>
            Paid plans bill on a recurring cycle through our payment partner, Dodo Payments. By
            subscribing, you authorize recurring charges to your chosen payment method until you
            cancel. Unless stated otherwise, fees are non-refundable; our refund position is
            described in the Refund Policy. We may change prices with reasonable advance notice, and
            changes apply only to future billing periods.
          </p>
        </LegalSection>

        <LegalSection id="intellectual-property" title="Intellectual Property">
          <p>
            The Service — including its software, design, and original content — is protected by
            copyright, which applies automatically. The Siora name and logo are not (yet)
            registered trademarks; they are used as unbrandmarked identifiers and common-law marks
            only. Nothing in these terms transfers ownership of the Service to you. If you believe
            any content on the Service infringes your rights, contact us and we will review it.
          </p>
        </LegalSection>

        <LegalSection id="your-content" title="Your Content">
          <p>
            You keep ownership of the content you create and upload. You grant us a limited,
            worldwide, non-exclusive license to host, store, process, and transmit that content as
            needed to operate and provide the Service, including passing the minimum necessary
            context to model providers and tools when you ask for a response. This license ends, for
            content you delete, when deletion takes effect in our systems.
          </p>
        </LegalSection>

        <LegalSection id="availability--changes" title="Availability & Changes">
          <p>
            We aim for high availability but do not guarantee uninterrupted or error-free service.
            AI output can be inaccurate or incomplete; treat generated content as a starting point,
            not professional advice. We may modify, suspend, or discontinue any part of the Service,
            with notice where practical.
          </p>
        </LegalSection>

        <LegalSection id="disclaimer--limitation-of-liability" title="Disclaimer & Limitation of Liability">
          <p>
            The Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without
            warranties of any kind, express or implied. To the maximum extent permitted by law,
            Siora Labs shall not be liable for any indirect, incidental, special, consequential, or
            punitive damages, or for any loss of data, profits, or goodwill, arising from your use
            of the Service. Our aggregate liability for claims relating to the Service is limited to
            the amounts you paid us in the 12 months preceding the claim.
          </p>
        </LegalSection>

        <LegalSection id="termination" title="Termination">
          <p>
            You may stop using the Service and delete your account at any time. We may suspend or
            terminate accounts that violate these terms or that create legal or security risk. On
            termination, your right to use the Service ends immediately and we handle your data as
            described in the Privacy Policy.
          </p>
        </LegalSection>

        <LegalSection id="governing-law" title="Governing Law">
          <p>
            These terms are governed by the laws of India, without regard to conflict-of-law
            principles. The courts of appropriate jurisdiction in India have exclusive authority
            over disputes arising from these terms.
          </p>
        </LegalSection>

        <LegalSection id="changes-to-these-terms" title="Changes to These Terms">
          <p>
            We may update these terms as the Service evolves. Material changes will be announced in
            the product or by email, and continuing to use the Service after changes take effect
            means you accept the updated terms.
          </p>
        </LegalSection>

        <LegalSection title="Contact Us">
          <p>Questions or concerns about these terms:</p>
          <LegalCard label="Siora Labs — Support">
            Email: <a href="mailto:founder@sioralabs.com" className="text-[var(--lagoon)] hover:underline">founder@sioralabs.com</a>
          </LegalCard>
        </LegalSection>
      </main>
    </LegalLayout>
  ),
})
