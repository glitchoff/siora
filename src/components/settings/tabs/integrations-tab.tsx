import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon, PuzzleIcon } from 'lucide-react'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'
import { McpPolicyTab } from '#/components/settings/tabs/mcp-policy-tab'

export function IntegrationsTab() {
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="Integrations"
        description="Skills, connectors, and MCP tool policies."
      />

      <SettingsCard
        title="Skills"
        description="Manage which skill packs are enabled and discover what's available."
      >
        <Link
          to="/skills"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--lagoon)]/30 bg-[var(--lagoon)]/5 px-4 py-3 text-sm font-medium text-[var(--lagoon-deep)] transition-colors hover:bg-[var(--lagoon)]/10 hover:underline"
        >
          <PuzzleIcon className="size-4 shrink-0" />
          Open skills page
          <ArrowUpRightIcon className="size-4 shrink-0" />
        </Link>
      </SettingsCard>

      <McpPolicyTab />
    </div>
  )
}