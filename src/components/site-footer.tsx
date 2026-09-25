import { Link } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { Button } from '#/components/ui/button'

const pills = [
  { label: 'Start a chat', to: '/c/new' },
  { label: 'Read the journal', to: '/blog' },
] as const

const legal = [
  { label: 'Terms', to: '/terms' },
  { label: 'Privacy', to: '/privacy' },
  { label: 'Refund policy', to: '/refund' },
  { label: 'Contact', to: '/contact' },
] as const

export function SiteFooter() {
  return (
    <>
      <footer className="footer-field relative isolate overflow-hidden">
        <div className="mx-auto flex min-h-[460px] w-full max-w-6xl flex-col px-4 pt-12 sm:px-6 sm:pt-14">
          <div className="flex flex-wrap items-center gap-2.5">
            {pills.map((pill) => (
              <Button
                key={pill.to}
                variant="secondary"
                size="sm"
                className="rounded-full bg-[var(--footer-pill)] text-[var(--footer-pill-fg)] hover:bg-[var(--footer-pill)]/90"
              >
                <Link to={pill.to} className="inline-flex items-center gap-1.5">
                  {pill.label}
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            ))}
          </div>

          <p className="mt-5 max-w-[46ch] text-sm leading-relaxed font-medium text-[var(--footer-fg)]">
            Siora is an agentic research engine. It connects to your apps over
            MCP, runs code in isolated sandboxes, and switches between frontier
            models — all in one workspace.
          </p>

          <div className="mt-auto">
            <p aria-hidden="true" className="footer-wordmark">
              Siora AI
            </p>
          </div>
        </div>
      </footer>

      <div className="border-t border-[var(--line)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Siora AI</p>
          <nav className="flex flex-wrap gap-x-5 gap-y-2">
            {legal.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </>
  )
}
