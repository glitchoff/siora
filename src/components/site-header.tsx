import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '#/components/ui/button'
import { ThemePicker } from '#/components/theme-picker'
import { ThemeToggle } from '#/components/theme-toggle'

const navLinks = [
  { label: 'Blog', to: '/blog' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
] as const

export function SiteLogo() {
  return (
    <Link to="/c/new" className="flex items-center gap-2.5">
      <span className="relative flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--lagoon)] to-[var(--palm)] shadow-sm">
        <svg viewBox="0 0 24 24" fill="none" className="size-4 text-white">
          <path
            d="M12 2C9 6 8 9 8 12a4 4 0 0 0 8 0c0-3-1-6-4-10Zm0 13.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
            fill="currentColor"
          />
        </svg>
      </span>
      <span className="text-lg font-bold tracking-tight text-foreground">Siora AI</span>
    </Link>
  )
}

export function SiteHeader() {
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[var(--header-bg)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <SiteLogo />

        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
              activeOptions={{ exact: true }}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <ThemePicker />
          <ThemeToggle />
          <Button variant="ghost" size="sm" className="hidden rounded-full sm:inline-flex">
            <Link to="/login">Sign in</Link>
          </Button>
          <Button size="sm" className="hidden rounded-full sm:inline-flex">
            <Link to="/c/new" className="inline-flex items-center gap-1">
              Get Started
              <ArrowUpRight className="size-4" />
            </Link>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="md:hidden"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-[var(--line)] bg-[var(--header-bg)] px-4 pt-2 pb-4 backdrop-blur-xl md:hidden">
          <nav className="flex flex-col gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/login"
              onClick={() => setOpen(false)}
              className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/c/new"
              onClick={() => setOpen(false)}
              className="mt-1 rounded-xl bg-[var(--lagoon-deep)] px-3 py-2.5 text-center text-sm font-semibold text-white"
            >
              Get Started
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  )
}