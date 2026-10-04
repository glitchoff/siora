import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Switch } from '#/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { cn } from '#/lib/utils'
import { useMcpStore, type McpServerInfo } from '#/lib/mcp/store'
import { useUser } from '#/lib/use-user.ts'

type AuthType = 'none' | 'apiKey' | 'oauth'
type TransportType = 'http' | 'sse'

/**
 * Modal to add (or edit) a custom MCP server by URL — no catalogue entry.
 * Mirrors siora-chat's connections manager: name + URL + segmented auth /
 * transport, optional API key, OAuth redirect, and an enabled toggle when
 * editing an existing server.
 */
export function CustomServerDialog({
  open,
  onOpenChange,
  onConnected,
  server,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConnected?: () => void
  server?: McpServerInfo | null
}) {
  const { user } = useUser()
  const connect = useMcpStore(s => s.connect)
  const update = useMcpStore(s => s.update)
  const busy = useMcpStore(s => s.busy)

  const editing = !!server
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [authType, setAuthType] = useState<AuthType>('none')
  const [transportType, setTransportType] = useState<TransportType>('http')
  const [apiKey, setApiKey] = useState('')
  const [isEnabled, setIsEnabled] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Initialise form state from the server when editing.
  const [hydratedId, setHydratedId] = useState<string | null>(null)
  if (editing && server && hydratedId !== server.id) {
    setHydratedId(server.id)
    setName(server.name)
    setUrl(server.url)
    setAuthType(server.authType === 'oauth' ? 'oauth' : server.authType === 'apiKey' ? 'apiKey' : 'none')
    setTransportType(server.transportType === 'sse' ? 'sse' : 'http')
    setIsEnabled(server.isEnabled)
    setApiKey('')
  }

  function reset() {
    setHydratedId(null)
    setName('')
    setUrl('')
    setAuthType('none')
    setTransportType('http')
    setApiKey('')
    setIsEnabled(true)
    setError(null)
  }

  const inFlight = busy[server?.id ?? '__custom__'] ?? false

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (user?.anon) {
      setError('Sign in to connect apps.')
      return
    }
    if (!name.trim()) {
      setError('Server name is required.')
      return
    }
    if (!url.trim()) {
      setError('Connection URL is required.')
      return
    }

    try {
      if (editing && server) {
        await update(server.id, {
          name: name.trim(),
          url: url.trim(),
          authType,
          transportType,
          isEnabled,
        })
        // Re-auth OAuth when the server requires it but has no token yet.
        if (authType === 'oauth' && server.oauthConnected !== true) {
          const startOauth = useMcpStore.getState().startOauth
          const authUrl = await startOauth(server.id)
          if (authUrl) window.open(authUrl, '_blank', 'noopener')
        }
      } else {
        await connect({
          name: name.trim(),
          url: url.trim(),
          transportType,
          authType,
          catalogId: null,
          apiKey: apiKey || undefined,
          headerName: apiKey ? 'Authorization' : undefined,
        })
        if (authType === 'oauth') {
          const created = useMcpStore.getState().servers.find(
            s => s.catalogId === null && s.name === name.trim(),
          )
          if (created) {
            const authUrl = await useMcpStore.getState().startOauth(created.id)
            if (authUrl) window.open(authUrl, '_blank', 'noopener')
          }
        }
      }
      onConnected?.()
      onOpenChange(false)
      reset()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    }
  }

  const segmentedBtn = (active: boolean) =>
    cn(
      'flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg transition-all cursor-pointer',
      active ? 'bg-card shadow border border-border/20' : 'text-muted-foreground',
    )

  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        onOpenChange(o)
        if (!o) {
          setError(null)
          reset()
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">
            {editing ? `Edit ${server?.name}` : 'Add custom server'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {editing
              ? 'Update the connection details for this MCP server.'
              : 'Point Siora at any HTTP or SSE MCP server with a name and connection URL.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="flex flex-col gap-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="custom-name">
              Server name
            </label>
            <Input
              id="custom-name"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Database Explorer"
              className="h-10"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="custom-url">
              Connection URL
            </label>
            <Input
              id="custom-url"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://server.com/mcp"
              className="h-10"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Auth</span>
              <div className="flex gap-1 rounded-xl bg-muted/50 p-0.5 border border-border/30">
                {(['none', 'apiKey', 'oauth'] as const).map(a => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAuthType(a)}
                    className={segmentedBtn(authType === a)}
                  >
                    {a === 'none' ? 'None' : a === 'apiKey' ? 'API key' : 'OAuth'}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Transport</span>
              <div className="flex gap-1 rounded-xl bg-muted/50 p-0.5 border border-border/30">
                {(['http', 'sse'] as const).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTransportType(t)}
                    className={cn(segmentedBtn(transportType === t), 'uppercase')}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {authType === 'apiKey' && (
            <div className="space-y-1.5">
              <label
                className="flex items-center gap-1.5 text-sm font-medium"
                htmlFor="custom-apikey"
              >
                <KeyRound className="size-3.5 shrink-0" />
                API key / token
              </label>
              <Input
                id="custom-apikey"
                type="password"
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder="token value (optional)"
                autoComplete="off"
                className="h-10"
              />
            </div>
          )}

          {authType === 'oauth' && !editing && (
            <p className="rounded-xl bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
              You will be redirected to authorize the app after saving.
            </p>
          )}

          {editing && (
            <div className="flex items-center justify-between rounded-2xl border border-border/40 bg-muted/40 p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold">Enabled</span>
                <span className="text-[10px] text-muted-foreground">
                  Toggle to temporarily suspend this server.
                </span>
              </div>
              <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
            </div>
          )}

          {error && <p className="text-destructive text-xs">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={inFlight}>
              {inFlight ? 'Please wait…' : editing ? 'Save changes' : 'Add server'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}