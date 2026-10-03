import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon, ScaleIcon } from 'lucide-react'

export function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--surface-strong)_65%,transparent)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link
            to="/"
            className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            Back
          </Link>
          <div className="flex items-center gap-2 font-bold text-foreground">
            <ScaleIcon className="size-5 text-[var(--lagoon)]" />
            <span>Siora AI</span>
          </div>
        </div>
      </header>

      {children}

      <footer className="border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--surface)_40%,transparent)] py-6">
        <div className="mx-auto max-w-3xl space-y-2 px-4 text-center text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Siora Labs. All rights reserved.</p>
          <div className="flex justify-center gap-4">
            <Link to="/terms" className="transition-colors hover:text-foreground hover:underline">Terms</Link>
            <Link to="/privacy" className="transition-colors hover:text-foreground hover:underline">Privacy</Link>
            <Link to="/refund" className="transition-colors hover:text-foreground hover:underline">Refund Policy</Link>
            <Link to="/contact" className="transition-colors hover:text-foreground hover:underline">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
