import { createFileRoute } from '@tanstack/react-router'
import { LegalLayout } from '#/components/site/legal-layout'
import { site } from '#/lib/seo'
import { pageHead } from '#/lib/head'
import { LegalCard as Card, LegalBullets as Bullets, LegalSection as Section, LegalToc as TableOfContents } from '#/components/site/legal-kit'

const LAST_UPDATED = 'October 3, 2026'

const TOC_ITEMS = [
  ['Summary', '#summary'],
  ['Information We Collect', '#information-we-collect'],
  ['How We Use Information', '#how-we-use-information'],
  ['AI Processing & Model Providers', '#ai-processing--model-providers'],
  ['Infrastructure & Data Storage', '#infrastructure--data-storage'],
  ['Connected Apps (MCP) & OAuth', '#connected-apps-mcp--oauth'],
  ['Web & Research Tools', '#web--research-tools'],
  ['Payments', '#payments'],
  ['Email Communications', '#email-communications'],
  ['Analytics & Cookies', '#analytics--cookies'],
  ['Data Retention & Deletion', '#data-retention--deletion'],
  ['Your Rights', '#your-rights'],
  ['Changes to This Policy', '#changes-to-this-policy'],
  ['Contact Us', '#contact-us'],
] as const

export const Route = createFileRoute('/privacy')({
  head: () =>
    pageHead({
      path: '/privacy',
      title: `Privacy Policy - ${site.name}`,
      description: `How ${site.name} collects, uses, and protects your data — account, AI providers, infrastructure, payments, and your rights.`,
    }),
  component: () => (
    <LegalLayout>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
        <div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>
        </div>

        <TableOfContents items={TOC_ITEMS} />

        <Section id="summary" title="Summary">
          <p>
            Siora AI is an agentic research engine. To run it, we process your account details, the
            messages you send, files you upload, and — when you connect them — data from third-party
            apps like GitHub, Dropbox, and Slack. We never sell your data. Model providers and
            infrastructure partners process data only to deliver the service you ask for.
          </p>
        </Section>

        <Section id="information-we-collect" title="Information We Collect">
          <Bullets
            items={[
              'Account information: name, email, and profile details from Google or GitHub when you sign in.',
              'Content you create: chat messages, prompts, agent configurations, and settings.',
              'Files you upload, stored privately in object storage and served only to you.',
              'Connection data: OAuth tokens for apps you explicitly connect, stored encrypted.',
              'Technical data: IP address, device and browser type, and usage events needed for security and reliability.',
            ]}
          />
        </Section>

        <Section id="how-we-use-information" title="How We Use Information">
          <p>We use the information we collect to:</p>
          <Bullets
            items={[
              'Deliver, maintain, and improve the service, including generating responses and running tools on your behalf.',
              'Authenticate you and keep your account secure.',
              'Process subscription payments through our payment partner.',
              'Monitor for abuse, enforce our Terms, and comply with legal obligations.',
              'Send transactional email (verification, receipts, security notices) — never marketing without consent.',
            ]}
          />
        </Section>

        <Section id="ai-processing--model-providers" title="AI Processing & Model Providers">
          <p>
            When you send a message, its content is forwarded to the model you (or your workspace)
            selected. Conversations are not used by us to train models. Depending on model choice,
            processing is handled by:
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Card label="Frontier model APIs">
              OpenAI, Anthropic, Google (Gemini), Groq, NVIDIA NIM, and OpenRouter, each processed
              under that provider&apos;s own data-processing terms.
            </Card>
            <Card label="Cloudflare Workers AI">
              On-platform inference for assistive features (e.g. titles, small utilities), running on
              Cloudflare&apos;s network.
            </Card>
          </div>
          <p>
            Sora may also use web browsing, code search, and media tools on your behalf. When a tool
            runs, only the minimal context needed for that step is sent to the tool provider.
          </p>
        </Section>

        <Section id="infrastructure--data-storage" title="Infrastructure & Data Storage">
          <p>Siora runs entirely on Cloudflare&apos;s global network:</p>
          <Bullets
            items={[
              'Cloudflare Workers — application logic and API endpoints.',
              'Cloudflare Hyperdrive → PostgreSQL (Neon) — your account, chat, and app data.',
              'Cloudflare R2 — private storage for uploaded files.',
              'Cloudflare Durable Objects & KV — coordination and caching for live chat.',
              'Upstash Redis — streaming coordination and OAuth session state for MCP connections.',
            ]}
          />
          <p>
            Data is encrypted in transit (TLS) and at rest by the underlying storage providers.
            Third-party connection secrets are additionally encrypted with AES-256-GCM before storage.
          </p>
        </Section>

        <Section id="connected-apps-mcp--oauth" title="Connected Apps (MCP) & OAuth">
          <p>
            You can connect external apps (such as GitHub, Dropbox, and Slack) so agents can act on
            your behalf. Connecting is always an explicit action you take. We store only the OAuth
            tokens those apps grant us, encrypted, and use them solely to perform the operations you
            request through the product. You can disconnect an app at any time from Settings, which
            removes our access tokens.
          </p>
        </Section>

        <Section id="web--research-tools" title="Web & Research Tools">
          <p>
            Research features may route queries through third-party search and content providers such
            as TinyFish, Parallel Web, and Exa. These providers receive the search query or URL needed
            to fulfil the request — not your account data or unrelated conversation history.
          </p>
        </Section>

        <Section id="payments" title="Payments">
          <p>
            Subscriptions are processed by <strong className="text-foreground">Dodo Payments</strong>.
            We never see or store your raw card numbers or bank credentials. Dodo handles checkout in
            compliance with applicable payment-card security standards, and shares with us only the
            data needed to maintain your subscription (plan, status, invoices).
          </p>
        </Section>

        <Section id="email-communications" title="Email Communications">
          <p>
            Transactional email is delivered through Cloudflare Email Service. We send only service
            and account-related email (verification, security notices, receipts). Every such email
            identifies us as the sender; you cannot opt out of critical security email while your
            account exists.
          </p>
        </Section>

        <Section id="analytics--cookies" title="Analytics & Cookies">
          <Bullets
            items={[
              'Cookies/localStorage keep you signed in and remember preferences like your theme.',
              'Optional product analytics (PostHog) help us understand feature usage; they are not used for advertising.',
              'We do not run third-party advertising trackers.',
            ]}
          />
        </Section>

        <Section id="data-retention--deletion" title="Data Retention & Deletion">
          <p>
            We keep your account and content while your account is active. You can delete chats,
            files, and app connections yourself in Settings, or request full account deletion by
            writing to us. Deleted content is removed from production systems within 30 days, subject
            to short-lived backups and legal retention duties.
          </p>
        </Section>

        <Section id="your-rights" title="Your Rights">
          <p>
            Depending on where you live (e.g. GDPR in the EU/UK, CCPA in California), you may have
            rights to access, correct, export, or delete your personal data, and to object to certain
            processing. To exercise any of these, contact us — we respond to verified requests within
            the timeframe required by applicable law.
          </p>
        </Section>

        <Section id="changes-to-this-policy" title="Changes to This Policy">
          <p>
            We may update this policy as the product evolves. Material changes will be announced in
            the product or by email, and the &ldquo;last updated&rdquo; date above always reflects the
            current version.
          </p>
        </Section>

        <Section title="Contact Us">
          <p>Questions, requests, or complaints about privacy can be sent to:</p>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
            <p className="font-semibold text-foreground">Siora Labs — Privacy Team</p>
            <p className="text-muted-foreground">
              Email:{' '}
              <a href="mailto:founder@sioralabs.com" className="text-[var(--lagoon)] hover:underline">
                founder@sioralabs.com
              </a>
            </p>
          </div>
        </Section>
      </main>
    </LegalLayout>
  ),
})
