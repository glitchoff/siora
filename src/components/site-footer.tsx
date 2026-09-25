import { Link } from '@tanstack/react-router'
import { Github, Twitter } from 'lucide-react'
import { SiteLogo } from '#/components/site-header'

const columns = [
  {
    title: 'Product',
    links: [
      { label: 'New Chat', to: '/c/new' },
      { label: 'Blog', to: '/blog' },
      { label: 'About', to: '/about' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', to: '/about' },
      { label: 'Contact', to: '/contact' },
      { label: 'Pricing', to: '/pricing' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms', to: '/terms' },
      { label: 'Privacy', to: '/privacy' },
      { label: 'Refund Policy', to: '/refund' },
    ],
  },
] as const

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-[var(--line)] bg-[var(--foam)]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="space-y-4 md:col-span-5">
            <SiteLogo />
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              AI that actually does stuff. Connect MCP tools, run code in sandboxes, and switch
              between frontier models in one workspace.
            </p>
            <div className="flex items-center gap-2">
              <Link
                to="/about"
                className="flex size-9 items-center justify-center rounded-full border border-[var(--line)] text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
                aria-label="GitHub"
              >
                <Github className="size-4" />
              </Link>
              <Link
                to="/about"
                className="flex size-9 items-center justify-center rounded-full border border-[var(--line)] text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
                aria-label="X (Twitter)"
              >
                <Twitter className="size-4" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            {columns.map((column) => (
              <div key={column.title}>
                <h3 className="text-xs font-bold tracking-wider text-foreground uppercase">
                  {column.title}
                </h3>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.to + link.label}>
                      <Link
                        to={link.to}
                        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-[var(--line)] pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} Siora AI. All rights reserved.</p>
          <p className="text-xs">Built with Siora.</p>
        </div>
      </div>
    </footer>
  )
}