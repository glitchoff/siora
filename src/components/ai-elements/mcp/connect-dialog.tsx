import { useState } from 'react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { faviconUrl, type CatalogItem } from '#/lib/mcp/catalogue'
import { useMcpStore, type McpServerInfo } from '#/lib/mcp/store'
import { useUser } from '#/lib/use-user.ts'

/** Modal that guides a catalogue entry through connect / API-key / OAuth. */
export function ConnectDialog({
  item,
  server,
  open,
  onOpenChange,
  onConnected,
}: {
  item: CatalogItem
  server: McpServerInfo | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConnected?: () => void
}) {
  const { user } = useUser()
  const connect = useMcpStore(s => s.connect)
  const startOauth = useMcpStore(s => s.startOauth)
  const busy = useMcpStore(s => s.busy)

  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string | null>(null)

  const isOauth = item.auth === 'oauth'
  const alreadyConnected =
    server != null && (server.authType !== 'oauth' || server.oauthConnected === true)
  const pendingOauth = server != null && isOauth && server.oauthConnected !== true

  const inFlight = busy[server?.id ?? item.id] ?? false
  const field = item.fields?.[0]

  async function handleConnect() {
    setError(null)
    if (user?.anon) {
      setError('Sign in to connect apps.')
      return
    }

    try {
      // Row already exists → just authorise if it needs to.
      if (server) {
        if (isOauth && server.oauthConnected !== true) {
          const authUrl = await startOauth(server.id)
          if (authUrl) window.open(authUrl, '_blank', 'noopener')
        }
        onConnected?.()
        return
      }

      await connect({
        name: item.name,
        url: item.url,
        transportType: item.transport === 'sse' ? 'sse' : 'http',
        authType: isOauth ? 'oauth' : item.auth === 'apikey' ? 'apiKey' : 'none',
        catalogId: item.id,
        apiKey: isOauth ? undefined : apiKey || undefined,
        headerName: field?.headerName,
      })

      if (isOauth) {
        const created = useMcpStore.getState().servers.find(s => s.catalogId === item.id)
        if (created) {
          const authUrl = await startOauth(created.id)
          if (authUrl) window.open(authUrl, '_blank', 'noopener')
        }
      }
      onConnected?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to connect')
    }
  }

  const cta =
    alreadyConnected
      ? 'Connected'
      : pendingOauth
        ? 'Authorize'
        : isOauth
          ? 'Continue with OAuth'
          : item.auth === 'apikey'
            ? 'Connect'
            : 'Add'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex size-12 items-center justify-center overflow-hidden rounded-xl border bg-background">
              <img src={faviconUrl(item.url, 64)} alt="" className="size-full object-contain p-1.5" />
            </div>
            <div>
              <DialogTitle className="text-lg">{item.name}</DialogTitle>
              <DialogDescription className="text-xs">{item.description}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* Owner link — catalogue hints point at the original site. */}
          <a
            href={item.maintainerUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="text-muted-foreground inline-flex items-center gap-1 text-xs hover:underline"
          >
            By {item.maintainer}
            <span aria-hidden>↗</span>
          </a>

          {isOauth ? (
            <div className="rounded-xl border px-4 py-3 text-sm">
              <p className="font-medium">Sign in with {item.name}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                We'll open {item.maintainer} in a new tab to authorise Siora.
                {pendingOauth ? ' You can re-authorise anytime.' : ''}
              </p>
            </div>
          ) : item.auth === 'apikey' ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium" htmlFor={`apikey-${item.id}`}>
                  {field?.label ?? 'API key'}
                </label>
                <Input
                  id={`apikey-${item.id}`}
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  placeholder={field?.placeholder}
                  autoComplete="off"
                />
                {field?.hintText && (
                  <p className="text-muted-foreground text-xs">
                    {field.hintText}{' '}
                    {field.hintUrl && (
                      <a
                        href={field.hintUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline hover:text-foreground"
                      >
                        Get one
                      </a>
                    )}
                  </p>
                )}
              </div>

              {field?.steps && field.steps.length > 0 && (
                <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-xs">
                  {field.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground rounded-xl border px-4 py-3 text-xs">
              This app needs no credentials. Add it and it's ready to use.
            </p>
          )}

          {error && <p className="text-destructive text-xs">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleConnect()}
            disabled={inFlight || alreadyConnected || (item.auth === 'apikey' && !apiKey)}
          >
            {inFlight ? 'Please wait…' : cta}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}