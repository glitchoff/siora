/**
 * /admin/design — design-tools index: links to admin-only design galleries.
 *
 * These pages are exploratory UI sandboxes (mock data, nothing live). They live
 * under `/admin` so only admins can reach them and they render inside the admin
 * chrome, not the public product chrome.
 */
import { createFileRoute, Link } from '@tanstack/react-router'
import { PaletteIcon } from 'lucide-react'
import { PageHeader, PageShell } from '../-_components'

export const Route = createFileRoute('/admin/design/')({
  component: AdminDesignIndex,
})

const GALLERIES: {
  to: string
  title: string
  desc: string
}[] = []

function AdminDesignIndex() {
  return (
    <PageShell>
      <PageHeader
        title="Design tools"
        subtitle="Admin-only sandboxes for exploring UI variants with mock data."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {GALLERIES.map((g) => (
          <Link
            key={g.to}
            to={g.to}
            className="group flex flex-col gap-1 rounded-2xl border border-[var(--line)]/50 bg-[var(--surface)] p-4 transition-colors hover:border-[var(--line)] hover:bg-[var(--surface)]/80"
          >
            <span className="flex items-center gap-2 font-medium">
              <PaletteIcon className="size-4 text-muted-foreground" />
              {g.title}
            </span>
            <span className="text-sm text-muted-foreground">{g.desc}</span>
          </Link>
        ))}
        {GALLERIES.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No galleries. The tool-step variants were collapsed into a single
            shell, so there is nothing left to compare.
          </p>
        )}
      </div>
    </PageShell>
  )
}