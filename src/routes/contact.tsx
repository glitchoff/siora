import { createFileRoute } from '@tanstack/react-router'
import { ClockIcon, MailIcon, ShieldAlertIcon } from 'lucide-react'
import { LegalLayout } from '#/components/site/legal-layout'
import { site } from '#/lib/seo'
import { pageHead } from '#/lib/head'
import { LegalCard } from '#/components/site/legal-kit'

const EMAIL = site.email

const AUTHOR = {
  name: 'Abhay Kumar',
  handle: 'abhayglitch',
  role: 'Founder, Siora',
  x: 'https://x.com/abhayglitch',
  github: 'https://github.com/glitchoff',
  email: `mailto:${EMAIL}`,
  pfp: '/authors/abhay-kumar.jpg',
}

function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z" />
    </svg>
  )
}

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.04.77 2.1 0 1.52-.01 2.74-.01 3.11 0 .3.2.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  )
}

function ContactCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof MailIcon
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="flex gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6">
      <div className="h-fit rounded-xl bg-[var(--lagoon)]/10 p-3 text-[var(--lagoon)]">
        <Icon className="size-6" />
      </div>
      <div>
        <h3 className="mb-1 text-base font-bold text-foreground">{title}</h3>
        <p className="mb-3 text-xs text-muted-foreground">{description}</p>
        {children}
      </div>
    </div>
  )
}

export const Route = createFileRoute('/contact')({
  head: () =>
    pageHead({
      path: '/contact',
      title: `Contact Us - ${site.name}`,
      description: `Get in touch with the ${site.name} team — support, billing, and grievance redressal. We typically respond within 24–48 hours.`,
    }),
  component: () => (
    <LegalLayout>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
        <div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Contact Us</h1>
          <p className="text-sm text-muted-foreground">
            We are here to help. Reach out through any of the channels below.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <ContactCard
            icon={MailIcon}
            title="Email Support"
            description="For all inquiries, account issues, and billing help."
          >
            <a href={`mailto:${EMAIL}`} className="text-sm font-semibold text-[var(--lagoon)] hover:underline">
              {EMAIL}
            </a>
          </ContactCard>
          <ContactCard
            icon={ClockIcon}
            title="Response Time"
            description="Our support team answers questions within our business hours."
          >
            <p className="text-sm font-medium text-muted-foreground">
              Typically responds in <span className="font-semibold text-foreground">24–48 hours</span>.
            </p>
          </ContactCard>
        </div>

        <section className="space-y-3">
          <h2 className="flex items-center gap-1.5 text-lg font-bold text-foreground">
            <ShieldAlertIcon className="size-5 text-amber-500" />
            Grievance Redressal
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            If you have escalations or compliance grievances regarding payments, data protection, or
            content on the service, you can reach our grievance desk directly:
          </p>
          <LegalCard label="Grievance Desk">
            <p>
              <span className="font-semibold text-foreground">Siora Grievance Officer</span>
            </p>
            <p>
              Email:{' '}
              <a href={`mailto:${EMAIL}`} className="text-[var(--lagoon)] hover:underline">
                {EMAIL}
              </a>
            </p>
          </LegalCard>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold text-foreground">Where to Go Next</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            For questions about how your data is handled, see the{' '}
            <a href="/privacy" className="text-[var(--lagoon)] hover:underline">Privacy Policy</a>. For
            subscription terms and acceptable use, see the{' '}
            <a href="/terms" className="text-[var(--lagoon)] hover:underline">Terms &amp; Conditions</a>.
            Refund eligibility is described in the{' '}
            <a href="/refund" className="text-[var(--lagoon)] hover:underline">Refund Policy</a>.
          </p>
        </section>

        <footer className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <img
              src={AUTHOR.pfp}
              alt={AUTHOR.name}
              width={48}
              height={48}
              className="size-12 shrink-0 rounded-lg border border-[var(--line)] object-cover"
            />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-foreground">
                {AUTHOR.name}
                <a
                  href={AUTHOR.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 text-[13px] font-normal text-muted-foreground transition-colors hover:text-[var(--lagoon)]"
                >
                  @{AUTHOR.handle}
                </a>
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{AUTHOR.role}</p>
              <div className="mt-3 flex items-center gap-1">
                <a
                  href={AUTHOR.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-[var(--lagoon)]/10 hover:text-[var(--lagoon)]"
                >
                  <XMark className="size-3.5" />
                  X
                </a>
                <a
                  href={AUTHOR.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-[var(--lagoon)]/10 hover:text-[var(--lagoon)]"
                >
                  <GitHubMark className="size-3.5" />
                  GitHub
                </a>
                <a
                  href={AUTHOR.email}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-[var(--lagoon)]/10 hover:text-[var(--lagoon)]"
                >
                  <MailIcon className="size-3.5" />
                  Email
                </a>
              </div>
            </div>
          </div>
        </footer>
      </main>
    </LegalLayout>
  ),
})
