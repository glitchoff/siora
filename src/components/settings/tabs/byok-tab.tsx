/**
 * BYOK settings tab.
 *
 * Two steps, in order: connect a provider with your own key, then register the
 * models you want from it. Registered models appear in the composer's model
 * picker and run on your key — Siora pays nothing for their tokens.
 *
 * The key is write-only. It is sent once, verified, stored encrypted, and never
 * returned; the UI only ever learns whether a provider is connected.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { useUser, useUserStore } from '#/lib/use-user'
import { useChatStore } from '#/lib/stores/chat'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'
import { providerSummaries, loadModelsFor } from '#/lib/ai/byok-catalog.ts'
import type { ByokCatalogModel } from '#/lib/ai/byok-catalog.ts'
import { DeliveriesSection } from '#/components/settings/deliveries-section'
import type { SioraModel } from '#/lib/ai/model.ts'
import { cn } from 'cn'

export function ByokTab() {
  const { user, loading } = useUser()
  const [connected, setConnected] = useState<string[]>([])
  const [models, setModels] = useState<SioraModel[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [activeProvider, setActiveProvider] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const [k, m] = await Promise.all([
      fetch('/api/user/keys').then(r => (r.ok ? r.json() : { connected: [] })),
      fetch('/api/user/models').then(r => (r.ok ? r.json() : { models: [] })),
    ])
    const nextModels = (m as { models: SioraModel[] }).models ?? []
    setConnected((k as { connected: string[] }).connected ?? [])
    setModels(nextModels)
    // Keep the shared store in step, so the composer's picker names a model the
    // moment it is added instead of waiting for a reload.
    useUserStore.getState().setByokModels(nextModels)
  }, [])

  useEffect(() => {
    if (!user || user.anon) return
    void refresh()
  }, [user, refresh])

  const dropModel = async (slug: string) => {
    setBusy(slug)
    try {
      const id = slug.replace(/^byok:/, '')
      const res = await fetch(`/api/user/models?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Could not remove the model')
      // Clear the composer's selection if it pointed at the model just removed.
      if (useChatStore.getState().selectedModelSlug === slug) {
        useChatStore.getState().setSelectedModel('')
      }
      await refresh()
      toast.success('Model removed')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" /> Loading…
      </div>
    )
  }

  if (!user || user.anon) {
    return (
      <>
        <SettingsHeader
          title="Bring your own key"
          description="Run models on your own provider account. Sign in to connect a provider."
        />
      </>
    )
  }

  return (
    <>
      <SettingsHeader
        title="Bring your own key"
        description="Run Siora on models from your own provider account. You pick the provider, you pick the models, and your provider bills you directly."
      />

      <SettingsCard
        title={<Step n={1} label="Your models" done={models.length > 0} />}
        description={
          models.length
            ? 'Pick any of these in the model menu, next to the built-in ones.'
            : 'Nothing added yet. Add a provider in step 2, then choose a model from it.'
        }
      >
        {models.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Models you add appear here and in the composer&rsquo;s model menu.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {models.map(model => (
              <li
                key={model.value}
                className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/40"
              >
                <img
                  src={`/logos/providers/${model.providerId}.svg`}
                  alt=""
                  aria-hidden
                  className="size-4 shrink-0"
                  onError={e => {
                    e.currentTarget.style.visibility = 'hidden'
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  {model.label}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{model.provider}</span>
                <button
                  type="button"
                  aria-label={`Remove ${model.label}`}
                  disabled={busy === model.value}
                  onClick={() => void dropModel(model.value)}
                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                >
                  {busy === model.value ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2Icon className="size-3.5" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>

      <SettingsCard
        title={<Step n={2} label="Connect a provider" done={connected.length > 0} />}
        description="Pick the service you already have an account with."
      >
        <ul className="flex flex-col divide-y divide-border/50">
          {providerSummaries.map(def => (
            <ProviderRow
              key={def.id}
              id={def.id}
              name={def.name}
              keyLabel={def.keyLabel}
              keyUrl={def.keyUrl}
              needsAccountId={def.api.includes('${accountId}')}
              modelCount={def.modelCount}
              isConnected={connected.includes(def.id)}
              expanded={activeProvider === def.id}
              onToggle={() => setActiveProvider(p => (p === def.id ? null : def.id))}
              onConnected={async () => {
                setActiveProvider(null)
                await refresh()
              }}
            />
          ))}
        </ul>
      </SettingsCard>

      <SettingsCard
        title={<Step n={3} label="Where runs go" />}
        description="Optional. Send a finished run to your own chat instead of only saving it in Siora."
      >
        <DeliveriesSection />
      </SettingsCard>
    </>
  )
}

/**
 * A numbered step label. The tab is a sequence — add a provider, choose models,
 * optionally pick where runs go — and the numbering is what makes that legible
 * without a paragraph explaining the order. `done` turns the number into a tick.
 */
function Step({ n, label, done }: { n: number; label: string; done?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium tabular-nums',
          done
            ? 'bg-[var(--lagoon)]/12 text-[var(--lagoon-deep)]'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {done ? <CheckIcon className="size-3" /> : n}
      </span>
      {label}
    </span>
  )
}

function ProviderRow({
  id,
  name,
  keyLabel,
  keyUrl,
  needsAccountId,
  modelCount,
  isConnected,
  expanded,
  onToggle,
  onConnected,
}: {
  id: string
  name: string
  keyLabel: string
  keyUrl: string
  needsAccountId: boolean
  modelCount: number
  isConnected: boolean
  expanded: boolean
  onToggle: () => void
  onConnected: () => Promise<void>
}) {
  const [apiKey, setApiKey] = useState('')
  const [accountId, setAccountId] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!apiKey.trim()) return
    setSaving(true)
    try {
      const res = await fetch('/api/user/keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: id, apiKey: apiKey.trim(), accountId: accountId.trim() || undefined }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not connect')
      setApiKey('')
      setAccountId('')
      toast.success(`${name} connected`)
      await onConnected()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not connect')
    } finally {
      setSaving(false)
    }
  }

  const disconnect = async () => {
    setSaving(true)
    try {
      const res = await fetch(`/api/user/keys?provider=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Could not disconnect')
      toast.success(`${name} disconnected`)
      await onConnected()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not disconnect')
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <img
          src={`/logos/providers/${id === 'cloudflare-workers-ai' ? 'cloudflare' : id}.svg`}
          alt=""
          aria-hidden
          className="size-4 shrink-0"
          onError={e => {
            e.currentTarget.style.visibility = 'hidden'
          }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm text-foreground">{name}</span>
            {isConnected && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <CheckIcon className="size-3" /> connected
              </span>
            )}
          </div>
          <span className="text-xs text-muted-foreground/70">{modelCount} models</span>
        </div>
        {isConnected ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => void disconnect()}
            className="shrink-0 text-xs"
          >
            Disconnect
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggle}
            className="shrink-0 text-xs"
          >
            <KeyRoundIcon className="size-3.5" /> Connect
          </Button>
        )}
      </div>

      {expanded && !isConnected && (
        <div className="mt-3 flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
          {needsAccountId && (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-account`} className="text-xs text-muted-foreground">
                Account ID
              </label>
              <Input
                id={`${id}-account`}
                value={accountId}
                onChange={e => setAccountId(e.target.value)}
                placeholder="From your provider dashboard"
                autoComplete="off"
              />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-key`} className="text-xs text-muted-foreground">
              {keyLabel}
            </label>
            <Input
              id={`${id}-key`}
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              placeholder="Paste here"
              type="password"
              autoComplete="off"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={saving || !apiKey.trim()}
              onClick={() => void submit()}
            >
              {saving ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
              Connect
            </Button>
            {keyUrl && (
              <a
                href={keyUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                Where to find it <ExternalLinkIcon className="size-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {isConnected && <AddModelPicker providerId={id} providerName={name} onAdded={onConnected} />}
    </li>
  )
}

/** Model list for a connected provider, with search and one-click add. */
function AddModelPicker({
  providerId,
  providerName,
  onAdded,
}: {
  providerId: string
  providerName: string
  onAdded: () => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<readonly ByokCatalogModel[]>([])
  const [loading, setLoading] = useState(true)

  // The model payload is ~232 kB, so it is fetched only when a provider row is
  // actually rendered — never at page load.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void loadModelsFor(providerId)
      .then(m => {
        if (!cancelled) setCatalog(m)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [providerId])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? catalog.filter(m => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      : catalog
    return list.slice(0, 12)
  }, [catalog, query])

  const add = async (modelId: string) => {
    setAdding(modelId)
    try {
      const res = await fetch('/api/user/models', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: providerId, modelId }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not add the model')
      toast.success('Model added')
      setQuery('')
      await onAdded()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add the model')
    } finally {
      setAdding(null)
    }
  }

  return (
    <div className="mt-2 ml-7 flex flex-col gap-2">
      <div className="relative">
        <SearchIcon className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground/50" />
        <Input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={`Add a ${providerName} model`}
          aria-label={`Search ${providerName} models`}
          className="pl-8 text-sm"
        />
      </div>
      <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto thin-scrollbar">
        {results.map(m => (
          <li key={m.id}>
            <button
              type="button"
              disabled={adding === m.id}
              onClick={() => void add(m.id)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            >
              <PlusIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-xs text-foreground">{m.name}</span>
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground/60">
                {m.context ? `${Math.round(m.context / 1000)}k` : ''}
              </span>
            </button>
          </li>
        ))}
        {results.length === 0 && (
          <li className="px-2 py-3 text-xs text-muted-foreground/60">
            {loading ? 'Loading models…' : 'No models match.'}
          </li>
        )}
      </ul>
    </div>
  )
}
