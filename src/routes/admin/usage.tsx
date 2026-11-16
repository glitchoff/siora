/**
 * /admin/usage — behavioural usage patterns.
 *
 * Client-only (`spa` mode), like every other admin tab: the Worker only runs
 * `/api/*`, so this page fetches its data from `/api/admin/usage` after mount.
 * The API re-checks the admin session server-side; the layout's AdminGate is a
 * UI convenience only.
 *
 * No message content is fetched. Every number here is an aggregate.
 */
import { createFileRoute } from '@tanstack/react-router'
import { PageHeader, PageShell } from './-_components'
import { UsageCharts } from './-usage-charts'

export const Route = createFileRoute('/admin/usage')({
  component: AdminUsage,
})

function AdminUsage() {
  return (
    <PageShell>
      <PageHeader
        title="Usage"
        subtitle="How the product is actually used. Aggregates only; no message content."
      />
      <UsageCharts />
    </PageShell>
  )
}
