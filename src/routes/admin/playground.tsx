/**
 * /admin/playground — test the embedding-model catalogs.
 *
 * Loads the catalog from /api/admin/playground (server-side gated) and runs a
 * single or batch embed via /api/admin/playground/embed. The page's own gating
 * is a UI convenience; both API routes re-check the admin session server-side.
 *
 * EMBEDDINGS ONLY for now — image / decision / reranker return later.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { CopyIcon, Loader2Icon, PlayIcon } from 'lucide-react'
import { PageHeader, PageShell, Panel, Loading } from './-_components'

type EmbeddingCatalogEntry = {
  value: string
  label: string
  description: string
  dimensions: number
  maxInputTokens: number
  inputPrice: number
  beta: boolean
}

type EmbeddingResult =
  | { kind: 'single'; dims: number; embedding: number[] }
  | { kind: 'batch'; dims: number; embeddings: number[][]; texts: string[] }

export const Route = createFileRoute('/admin/playground')({
  loader: async () => {
    try {
      const res = await fetch('/api/admin/playground')
      if (res.status === 401 || res.status === 403) return { catalogs: null }
      if (!res.ok) return { catalogs: null }
      const data = (await res.json()) as { embedding: EmbeddingCatalogEntry[] }
      return { catalogs: data.embedding ?? [] }
    } catch {
      return { catalogs: null }
    }
  },
  component: PlaygroundPage,
})

function PlaygroundPage() {
  const { catalogs } = Route.useLoaderData()
  const [mode, setMode] = useState<'single' | 'batch'>('single')

  return (
    <PageShell>
      <PageHeader
        title="Playground"
        subtitle="Test the embedding models (semantic vector catalog)."
      />
      {!catalogs ? (
        <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
          Could not load model catalogs.
        </p>
      ) : (
        <>
          <div className="flex gap-2">
            {(['single', 'batch'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors ${
                  mode === k
                    ? 'bg-[var(--lagoon)]/15 text-[var(--lagoon-deep)]'
                    : 'text-muted-foreground hover:bg-[var(--surface)]/60'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
          <EmbeddingPanel key={mode} mode={mode} models={catalogs} />
        </>
      )}
    </PageShell>
  )
}

/* ── Embedding ────────────────────────────────────────────────────────── */
function EmbeddingPanel({
  mode,
  models,
}: {
  mode: 'single' | 'batch'
  models: EmbeddingCatalogEntry[]
}) {
  const [model, setModel] = useState(models[0]?.value ?? '')
  const [text, setText] = useState('The quick brown fox jumps over the lazy dog.')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<EmbeddingResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const isBatch = mode === 'batch'
      const values = isBatch
        ? text.split('\n').map((l) => l.trim()).filter(Boolean)
        : [text]
      if (values.length === 0) {
        setError('Enter at least one value.')
        setRunning(false)
        return
      }
      const res = await fetch('/api/admin/playground/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isBatch ? { model, values } : { model, value: text }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        kind?: 'single' | 'batch'
        dims?: number
        embedding?: number[]
        embeddings?: number[][]
        error?: string
      }
      if (!res.ok || !data.ok) {
        setError(data.error ?? `Failed (${res.status})`)
      } else if (data.kind === 'batch' && data.embeddings) {
        setResult({
          kind: 'batch',
          dims: data.dims ?? data.embeddings[0]?.length ?? 0,
          embeddings: data.embeddings,
          texts: values,
        })
      } else if (data.embedding) {
        setResult({ kind: 'single', dims: data.dims ?? data.embedding.length, embedding: data.embedding })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setRunning(false)
    }
  }, [model, text, mode])

  const selected = models.find((m) => m.value === model)

  return (
    <Panel
      title={mode === 'single' ? 'Embed single value' : 'Embed batch (one per line)'}
      action={
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--lagoon)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {running ? <Loader2Icon className="size-4 animate-spin" /> : <PlayIcon className="size-4" />}
          Embed
        </button>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <label htmlFor="playground-model" className="text-xs font-medium text-muted-foreground">Model</label>
        <select
          id="playground-model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
        >
          {models.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label} · {m.dimensions}-dim · ${m.inputPrice}/M{m.beta ? ' · beta' : ''}
            </option>
          ))}
        </select>
        {selected && (
          <p className="-mt-1 text-xs text-muted-foreground">{selected.description}</p>
        )}

        <label htmlFor="playground-text" className="text-xs font-medium text-muted-foreground">
          {mode === 'single' ? 'Text' : 'Lines (one value per line)'}
        </label>
        <textarea
          id="playground-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={mode === 'single' ? 2 : 4}
          className="rounded-xl border border-[var(--line)]/40 bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
        />

        {error && (
          <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        {running ? (
          <Loading label="Embedding…" />
        ) : result ? (
          <ResultView result={result} />
        ) : (
          <p className="text-sm text-muted-foreground">Result appears here.</p>
        )}
      </div>
    </Panel>
  )
}

function ResultView({ result }: { result: EmbeddingResult }) {
  if (result.kind === 'single') {
    return (
      <VectorBox
        label={`Vector (${result.dims} dims)`}
        values={result.embedding}
      />
    )
  }
  const items = result.embeddings.map((vec, i) => ({
    vec,
    label: `#${i + 1} — “${result.texts[i]?.slice(0, 24) ?? ''}…”`,
  }))
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {result.embeddings.length} vectors · {result.dims} dims each
        · {(JSON.stringify(result.embeddings).length / 1024).toFixed(2)} KB total
      </p>
      {items.map((item) => (
        <VectorBox
          key={item.label}
          label={item.label}
          values={item.vec}
        />
      ))}
    </div>
  )
}

function VectorBox({
  label,
  values,
}: {
  label: string
  values: number[]
}) {
  const [copied, setCopied] = useState(false)
  const preview = values.slice(0, 8)
  const sizeKb = JSON.stringify(values).length / 1024
  return (
    <div className="rounded-xl border border-[var(--line)]/40 bg-[var(--surface)]/40 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {label} · <span className="font-normal text-muted-foreground">{sizeKb.toFixed(2)} KB</span>
        </p>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(JSON.stringify(values))
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-[var(--lagoon-deep)]"
        >
          <CopyIcon className="size-3.5" />
          {copied ? 'Copied' : 'Copy full'}
        </button>
      </div>
      <p className="break-all font-mono text-xs text-muted-foreground">
        [{preview.join(', ')}
        {values.length > preview.length ? ', …' : ''}]
      </p>
    </div>
  )
}