import { useCallback, useEffect, useState } from 'react'
import { Loader2Icon, ShieldCheckIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { useMcpStore, type McpServerInfo } from '#/lib/mcp/store'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { cn } from 'cn'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'

type PolicyAction = 'always' | 'deny'

interface McpPolicy {
  id: string
  serverId: string
  serverName: string
  toolName: string
  action: PolicyAction
  updatedAt?: string | null
}

export function McpPolicyTab() {
  const { user } = useUser()
  const [policies, setPolicies] = useState<McpPolicy[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [formServer, setFormServer] = useState('')
  const [formTool, setFormTool] = useState('')
  const [formAction, setFormAction] = useState<PolicyAction>('always')

  const servers = useMcpStore((s) => s.servers)
  const refresh = useMcpStore((s) => s.refresh)

  const loadPolicies = useCallback(async () => {
    if (!user || user.anon) return
    try {
      const res = await fetch('/api/mcp/policies')
      if (res.ok) {
        const data = (await res.json()) as { policies?: McpPolicy[] }
        setPolicies(data.policies ?? [])
      }
    } catch {
      // keep current list
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadPolicies()
    if (user && !user.anon) void refresh()
  }, [loadPolicies, refresh, user])

  async function addPolicy() {
    if (!formServer || !formTool.trim()) return
    setSaving(true)
    try {
      const res = await fetch('/api/mcp/policies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverId: formServer, toolName: formTool.trim(), action: formAction }),
      })
      if (res.ok) {
        toast.success('Policy saved')
        setFormTool('')
        await loadPolicies()
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        toast.error(data?.error ?? 'Failed to save policy')
      }
    } catch {
      toast.error('Failed to save policy')
    } finally {
      setSaving(false)
    }
  }

  async function removePolicy(id: string) {
    try {
      const res = await fetch('/api/mcp/policies', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      if (res.ok) {
        setPolicies(prev => prev.filter(p => p.id !== id))
        toast.success('Policy removed')
      }
    } catch {
      toast.error('Failed to remove policy')
    }
  }

  if (!user || user.anon) {
    return (
      <div className="flex flex-col items-center gap-4 py-20 text-center">
        <ShieldCheckIcon className="size-8 text-muted-foreground" />
        <p className="text-sm text-foreground/85">
          Sign in to manage your MCP approval policies.
        </p>
        <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="MCP tool policies"
        description="When the model calls an MCP tool, its approval policy decides whether it runs automatically (Always), is blocked (Deny), or asks you first (no policy)."
      />

      <SettingsCard title="Add policy">
        <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto_auto]">
          <div>
            <Label className="mb-1 block text-xs">Connector</Label>
            <Select value={formServer} onValueChange={(v) => setFormServer(v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select connector" />
              </SelectTrigger>
              <SelectContent>
                {servers.map((s: McpServerInfo) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="mb-1 block text-xs">Tool name</Label>
            <Input
              placeholder="e.g. execute_sql"
              value={formTool}
              onChange={(e) => setFormTool(e.target.value)}
            />
          </div>
          <div>
            <Label className="mb-1 block text-xs">Policy</Label>
            <Select value={formAction} onValueChange={(v) => setFormAction(v as PolicyAction)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="always">Always allow</SelectItem>
                <SelectItem value="deny">Always deny</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button
              disabled={saving || !formServer || !formTool.trim()}
              onClick={() => void addPolicy()}
            >
              {saving ? <Loader2Icon className="size-4 animate-spin" /> : 'Save'}
            </Button>
          </div>
        </div>
      </SettingsCard>

      <div>
        {loading ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2Icon className="mr-2 size-4 animate-spin" /> Loading…
          </div>
        ) : policies.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <ShieldCheckIcon className="size-6" />
            No policies yet. Tools without a policy ask you for approval each time.
          </div>
        ) : (
          <div className="space-y-2">
            {policies.map(policy => (
              <div
                key={policy.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)]/40 bg-background/50 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{policy.toolName}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-medium',
                        policy.action === 'always'
                          ? 'bg-success/10 text-success'
                          : 'bg-destructive/10 text-destructive',
                      )}
                    >
                      {policy.action === 'always' ? 'Always allow' : 'Always deny'}
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {policy.serverName} · {policy.serverId.slice(0, 8)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => void removePolicy(policy.id)}
                  aria-label={`Remove policy for ${policy.toolName}`}
                >
                  <Trash2Icon className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}