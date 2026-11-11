/**
 * The "this agent needs a connection" gate, as a hook.
 *
 * Every way into an agent — the catalogue card, the recently-used chip, the
 * agent page's button and its suggestion chips — has to refuse the same way.
 * Writing that four times is how the four drift apart, and it already had:
 * the agent page gated on connections while the catalogue did not, so
 * `/agents` happily started a chat that could only fail on send.
 *
 * The refusal is a dialog, not a redirect. Sending someone to `/apps` loses
 * their place and asks them to find the same server again in a grid of
 * seventy; the dialog connects the exact thing that is missing and calls back
 * when it is done.
 *
 * Requirements are handled **one at a time**: an agent may need two connectors,
 * and a dialog that asks for both at once is a wall. The first missing one is
 * offered, and once connected the next takes its place.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { useMcpStore } from '#/lib/mcp/store'
import { getCatalogItem, type CatalogItem } from '#/lib/mcp/catalogue'
import { useAuthModal } from '#/lib/stores/auth-modal'
import type { ModeConfig } from '#/lib/modes/types'

export interface ConnectionGate {
  /**
   * Call before starting a chat. Returns true when the start must be
   * abandoned — the dialog (or the sign-in modal) is now open instead.
   */
  blocked: (mode: ModeConfig) => boolean
  /** The dialog to render, or null when nothing is being asked for. */
  dialog: React.ReactNode
  /** True when every required connection is present and enabled. */
  ready: (mode: ModeConfig) => boolean
  /** Required ids that are missing or switched off. */
  missingFor: (mode: ModeConfig) => string[]
}

export function useConnectionGate(): ConnectionGate {
  const servers = useMcpStore((s) => s.servers)
  const refresh = useMcpStore((s) => s.refresh)
  const toggle = useMcpStore((s) => s.toggle)
  const busy = useMcpStore((s) => s.busy)

  // Load once per mount so a connection made elsewhere shows up here.
  useEffect(() => {
    void refresh()
  }, [refresh])

  /** catalogId -> row, so a disabled server is distinguishable from none. */
  const byCatalogId = useMemo(() => {
    const map = new Map<string, (typeof servers)[number]>()
    for (const s of servers) if (s.catalogId) map.set(s.catalogId, s)
    return map
  }, [servers])

  const missingFor = useCallback(
    (mode: ModeConfig) =>
      (mode.capabilities?.connections ?? []).filter((id) => {
        const row = byCatalogId.get(id)
        return !row || !row.isEnabled
      }),
    [byCatalogId],
  )

  const ready = useCallback((mode: ModeConfig) => missingFor(mode).length === 0, [missingFor])

  // Which agent is asking, and which of its requirements we are on. Storing
  // the mode (not just the item) is what lets the gate advance: after one
  // connector is added, the same mode is re-checked for the next.
  const [asking, setAsking] = useState<{ mode: ModeConfig; item: CatalogItem } | null>(null)

  /** Re-check the asking mode and either advance or close. */
  const advance = useCallback(
    async (mode: ModeConfig) => {
      await refresh()
      const serversNow = useMcpStore.getState().servers
      const on = new Set(
        serversNow.filter((s) => s.isEnabled && s.catalogId).map((s) => s.catalogId as string),
      )
      const next = (mode.capabilities?.connections ?? []).find((id) => !on.has(id))
      if (!next) {
        setAsking(null)
        return
      }
      const item = getCatalogItem(next)
      setAsking(item ? { mode, item } : null)
    },
    [refresh],
  )

  const blocked = useCallback(
    (mode: ModeConfig) => {
      const missing = missingFor(mode)
      if (missing.length === 0) return false

      // Guests have no connectors at all, so the first step is an account.
      if (!useMcpStore.getState().loaded) {
        useAuthModal.getState().open()
        return true
      }

      const item = getCatalogItem(missing[0])
      if (!item) return false
      setAsking({ mode, item })
      return true
    },
    [missingFor],
  )

  const dialog = asking ? (
    <ConnectionRequirementDialog
      item={asking.item}
      modeName={asking.mode.name}
      onOpenChange={(open) => {
        if (!open) setAsking(null)
      }}
      onConnected={() => advance(asking.mode)}
      onToggleOn={async () => {
        const row = byCatalogId.get(asking.item.id)
        if (row) await toggle(row.id, true)
        await advance(asking.mode)
      }}
      isOff={Boolean(byCatalogId.get(asking.item.id) && !byCatalogId.get(asking.item.id)!.isEnabled)}
      inFlight={busy[byCatalogId.get(asking.item.id)?.id ?? asking.item.id] ?? false}
    />
  ) : null

  return { blocked, dialog, ready, missingFor }
}

/**
 * The dialog itself. Kept here rather than in the components tree because it is
 * only ever opened by the gate, and it exists to explain *why* this agent is
 * refusing — context the Apps page does not have.
 */
function ConnectionRequirementDialog({
  item,
  modeName,
  onOpenChange,
  onConnected,
  onToggleOn,
  isOff,
  inFlight,
}: {
  item: CatalogItem
  modeName: string
  onOpenChange: (open: boolean) => void
  onConnected: () => Promise<void> | void
  onToggleOn: () => Promise<void> | void
  isOff: boolean
  inFlight: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const connect = useMcpStore((s) => s.connect)
  const startOauth = useMcpStore((s) => s.startOauth)
  const isOauth = item.auth === 'oauth'
  const field = item.fields?.[0]
  const [apiKey, setApiKey] = useState('')

  async function run() {
    setError(null)
    try {
      if (isOff) {
        await onToggleOn()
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
        const created = useMcpStore.getState().servers.find((s) => s.catalogId === item.id)
        if (created) {
          const authUrl = await startOauth(created.id)
          if (authUrl) window.open(authUrl, '_blank', 'noopener')
        }
      }
      await onConnected()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to connect')
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{modeName} needs {item.name}</DialogTitle>
          <DialogDescription>
            {isOff
              ? 'It is already connected, just switched off. Turn it on and the agent can run.'
              : `${item.description} Without it ${modeName} cannot do its job, so it will not start.`}
          </DialogDescription>
        </DialogHeader>

        {!isOff && item.auth === 'apikey' && (
          <Input
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={field?.placeholder ?? 'API key'}
            aria-label={field?.label ?? 'API key'}
            autoComplete="off"
          />
        )}

        {error && <p className="text-destructive text-xs">{error}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Not now
          </Button>
          <Button
            onClick={() => void run()}
            disabled={inFlight || (item.auth === 'apikey' && !isOff && !apiKey)}
          >
            {inFlight ? 'Please wait…' : isOff ? 'Turn on' : isOauth ? 'Authorize' : 'Connect'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
