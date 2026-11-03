import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon, PuzzleIcon } from 'lucide-react'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'
import { McpPolicyTab } from '#/components/settings/tabs/mcp-policy-tab'

export function IntegrationsTab() {
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="Integrations"
        description="Skills, connectors and MCP tool policies"
      />

      <SettingsCard
        title="Skills"
        description="Skill packs the assistant can load, and the ones you have enabled"
      >
        <Link
          to="/skills"
          className="inline-flex items-center gap-2 self-start rounded-lg px-2 py-1 -mx-2 text-sm font-medium text-[var(--lagoon-deep)] transition-colors hover:bg-[var(--lagoon)]/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <PuzzleIcon className="size-4 shrink-0" />
          Open skills
          <ArrowUpRightIcon className="size-4 shrink-0" />
        </Link>
      </SettingsCard>

      <McpPolicyTab />
    </div>
  )
}