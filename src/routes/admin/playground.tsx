/**
 * /admin/playground — test the model catalogs.
 *
 * Loads the catalogs from /api/admin/playground (server-side gated) and runs
 * tests via the gated POST routes. The page's own gating is a UI convenience;
 * every API route re-checks the admin session server-side.
 *
 * Tabs: Embedding (single/batch) + Image (gen, with editing for supported
 * models). Decision / reranker return later.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useRef, useState } from 'react'
import { CopyIcon, ImagePlusIcon, Loader2Icon, PlayIcon } from 'lucide-react'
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

type ImageCatalogEntry = {
  value: string
  label: string
  description: string
  price: string
  tier: string
  editing: boolean
  transport: 'multipart' | 'json'
}

type RerankerCatalogEntry = {
  value: string
  label: string
  description: string
  provider: string
  maxContextTokens: number
  inputPrice: number
}

type DecisionCatalogEntry = {
  value: string
  label: string
  description: string
  provider: string
  contextWindow: number
  vision: boolean
  media: string | null
  maxQuestions: number
  inputPrice: number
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
      const data = (await res.json()) as {
        embedding: EmbeddingCatalogEntry[]
        image: ImageCatalogEntry[]
        reranker: RerankerCatalogEntry[]
        decision: DecisionCatalogEntry[]
      }
      return { catalogs: data }
    } catch {
      return { catalogs: null }
    }
  },
  component: PlaygroundPage,
})

function PlaygroundPage() {
  const { catalogs } = Route.useLoaderData()
  const [tab, setTab] = useState<'embedding' | 'image' | 'reranker' | 'decision'>('embedding')

  return (
    <PageShell>
      <PageHeader
        title="Playground"
        subtitle="Test the model catalogs — embeddings, image generation, reranking, and decision models."
      />
      {!catalogs ? (
        <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
          Could not load model catalogs.
        </p>
      ) : (
        <>
          <div className="flex gap-2">
            {(['embedding', 'image', 'reranker', 'decision'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors ${
                  tab === k
                    ? 'bg-[var(--lagoon)]/15 text-[var(--lagoon-deep)]'
                    : 'text-muted-foreground hover:bg-[var(--surface)]/60'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
          {tab === 'embedding' ? (
            <EmbeddingSection models={catalogs.embedding ?? []} />
          ) : tab === 'image' ? (
            <ImageSection models={catalogs.image ?? []} />
          ) : tab === 'reranker' ? (
            <RerankerSection models={catalogs.reranker ?? []} />
          ) : (
            <DecisionSection models={catalogs.decision ?? []} />
          )}
        </>
      )}
    </PageShell>
  )
}

/* ══ Embedding ══════════════════════════════════════════════════════════ */
function EmbeddingSection({ models }: { models: EmbeddingCatalogEntry[] }) {
  const [mode, setMode] = useState<'single' | 'batch'>('single')
  return (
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
      <EmbeddingPanel key={mode} mode={mode} models={models} />
    </>
  )
}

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

/* ══ Image ══════════════════════════════════════════════════════════════ */
type ImageResult = {
  filename: string
  size: number
}

function ImageSection({ models }: { models: ImageCatalogEntry[] }) {
  const [model, setModel] = useState(models[0]?.value ?? '')
  const [prompt, setPrompt] = useState('A serene mountain lake at sunrise, photorealistic')
  const [size, setSize] = useState('1024x1024')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ImageResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refImage, setRefImage] = useState<{ base64: string; mimeType: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selected = models.find((m) => m.value === model)
  const canEdit = selected?.editing ?? false

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const body: Record<string, unknown> = { model, prompt }
      if (size) body.size = size
      if (refImage) body.images = [{ base64: refImage.base64, mimeType: refImage.mimeType }]

      const res = await fetch('/api/admin/playground/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await res.json()) as {
        ok?: boolean
        filename?: string
        size?: number
        error?: string
      }
      if (!res.ok || !data.ok) {
        setError(data.error ?? `Failed (${res.status})`)
      } else {
        setResult({ filename: data.filename ?? '', size: data.size ?? 0 })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setRunning(false)
    }
  }, [model, prompt, size, refImage])

  const onPickRefImage = useCallback((file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' ? reader.result : ''
      setRefImage({ base64, mimeType: file.type || 'image/png' })
    }
    reader.readAsDataURL(file)
  }, [])

  return (
    <Panel
      title="Image generation"
      action={
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--lagoon)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {running ? <Loader2Icon className="size-4 animate-spin" /> : <PlayIcon className="size-4" />}
          Generate
        </button>
      }
    >
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <label htmlFor="playground-image-model" className="text-xs font-medium text-muted-foreground">Model</label>
          <select
            id="playground-image-model"
            value={model}
            onChange={(e) => { setModel(e.target.value); setRefImage(null) }}
            className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
          >
            {models.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} · {m.price} · {m.tier}
              </option>
            ))}
          </select>
          {selected && (
            <p className="-mt-1 text-xs text-muted-foreground">
              {selected.description}
              {selected.transport === 'multipart' ? ' · multipart input' : ''}
            </p>
          )}

          <label htmlFor="playground-image-prompt" className="text-xs font-medium text-muted-foreground">Prompt</label>
          <textarea
            id="playground-image-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            className="rounded-xl border border-[var(--line)]/40 bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
          />

          <label htmlFor="playground-image-size" className="text-xs font-medium text-muted-foreground">Size</label>
          <input
            id="playground-image-size"
            value={size}
            onChange={(e) => setSize(e.target.value)}
            placeholder="1024x1024"
            className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
          />

          {canEdit && (
            <div>
              <span className="text-xs font-medium text-muted-foreground">
                Reference image (editing) — optional
              </span>
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-[var(--line)]/40 bg-[var(--surface)]/40 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)]"
                >
                  <ImagePlusIcon className="size-4" />
                  {refImage ? 'Replace' : 'Choose image'}
                </button>
                {refImage && (
                  <div className="flex items-center gap-2">
                    <img
                      src={refImage.base64}
                      alt="Reference"
                      className="h-12 w-12 rounded-lg border border-[var(--line)]/40 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setRefImage(null)}
                      className="text-xs text-destructive hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onPickRefImage(e.target.files?.[0])}
                />
              </div>
              {refImage && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Editing prompt hint: reference the image as “image 0”, e.g. “make image 0 a sunset”.
                </p>
              )}
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-[var(--line)]/40 bg-[var(--surface)]/40 p-3">
          {running ? (
            <Loading label="Generating…" />
          ) : result ? (
            <ImageResultDisplay result={result} />
          ) : (
            <p className="text-sm text-muted-foreground">Result appears here.</p>
          )}
        </div>
      </div>
    </Panel>
  )
}

/** Shows the generated image via the gated serve route (the public object URL
 *  is not usable — the R2 bucket's public host does not expose these objects). */
function ImageResultDisplay({ result }: { result: ImageResult }) {
  const src = `/api/admin/play/${result.filename}`
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <img src={src} alt="Generated" className="max-h-[360px] rounded-lg" />
      <p className="text-xs text-muted-foreground">
        {(result.size / 1024).toFixed(1)} KB
      </p>
      <a
        href={src}
        target="_blank"
        rel="noreferrer"
        className="break-all text-xs text-[var(--lagoon-deep)] underline"
      >
        {src}
      </a>
    </div>
  )
}

/* ══ Reranker ════════════════════════════════════════════════════════════ */
type RerankResultItem = {
  originalIndex: number
  score: number
  document: string
}

function RerankerSection({ models }: { models: RerankerCatalogEntry[] }) {
  const [model, setModel] = useState(models[0]?.value ?? '')
  const [query, setQuery] = useState('talk about rain')
  const [docsText, setDocsText] = useState(
    'sunny day at the beach\nrainy afternoon in the city\nsnowy night in the mountains',
  )
  const [topN, setTopN] = useState('')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<RerankResultItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selected = models.find((m) => m.value === model)

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const documents = docsText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      if (!query.trim()) {
        setError('Enter a query.')
        setRunning(false)
        return
      }
      if (documents.length === 0) {
        setError('Enter at least one document (one per line).')
        setRunning(false)
        return
      }
      const body: Record<string, unknown> = { model, query, documents }
      const n = Number(topN)
      if (topN && Number.isFinite(n) && n > 0) body.topN = n

      const res = await fetch('/api/admin/playground/rerank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await res.json()) as {
        ok?: boolean
        rankings?: RerankResultItem[]
        error?: string
      }
      if (!res.ok || !data.ok) {
        setError(data.error ?? `Failed (${res.status})`)
      } else {
        setResult(data.rankings ?? [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setRunning(false)
    }
  }, [model, query, docsText, topN])

  return (
    <Panel
      title="Rerank documents"
      action={
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--lagoon)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {running ? <Loader2Icon className="size-4 animate-spin" /> : <PlayIcon className="size-4" />}
          Rerank
        </button>
      }
    >
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <label htmlFor="playground-rerank-model" className="text-xs font-medium text-muted-foreground">Model</label>
          <select
            id="playground-rerank-model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
          >
            {models.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} · ${m.inputPrice}/M
              </option>
            ))}
          </select>
          {selected && (
            <p className="-mt-1 text-xs text-muted-foreground">{selected.description}</p>
          )}

          <label htmlFor="playground-rerank-query" className="text-xs font-medium text-muted-foreground">Query</label>
          <textarea
            id="playground-rerank-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={2}
            className="rounded-xl border border-[var(--line)]/40 bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
          />

          <label htmlFor="playground-rerank-docs" className="text-xs font-medium text-muted-foreground">
            Documents (one per line)
          </label>
          <textarea
            id="playground-rerank-docs"
            value={docsText}
            onChange={(e) => setDocsText(e.target.value)}
            rows={4}
            className="rounded-xl border border-[var(--line)]/40 bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
          />

          <label htmlFor="playground-rerank-topn" className="text-xs font-medium text-muted-foreground">
            Top N (optional)
          </label>
          <input
            id="playground-rerank-topn"
            type="number"
            min={1}
            value={topN}
            onChange={(e) => setTopN(e.target.value)}
            placeholder="all"
            className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
          />

          {error && (
            <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex min-h-[260px] flex-col justify-center rounded-xl border border-[var(--line)]/40 bg-[var(--surface)]/40 p-3">
          {running ? (
            <Loading label="Reranking…" />
          ) : result ? (
            <div className="flex flex-col gap-2">
              {result.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rankings returned.</p>
              ) : (
                result.map((r) => (
                  <div
                    key={r.originalIndex}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)]/40 bg-background/60 p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium">
                        #{r.originalIndex + 1} · score {r.score.toFixed(4)}
                      </p>
                      <p className="break-words text-sm text-muted-foreground">{r.document}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Result appears here.</p>
          )}
        </div>
      </div>
    </Panel>
  )
}

/* ══ Decision ══════════════════════════════════════════════════════════════ */
type DecisionAnswer = Record<string, unknown>

function DecisionSection({ models }: { models: DecisionCatalogEntry[] }) {
  const [model, setModel] = useState(models[0]?.value ?? '')
  const [state, setState] = useState(
    'Checkout has been failing for every customer for the last hour. Team is short-staffed.',
  )
  const [schemaText, setSchemaText] = useState(
    JSON.stringify(
      {
        urgent: { type: 'noul', instructions: 'Is this support request urgent?' },
        team: {
          type: 'choice',
          instructions: 'Which team should handle this request?',
          criteria: {
            billing: 'Payments, invoices, and refunds',
            technical: 'Outages, errors, and configuration',
            sales: 'Plans and upgrades',
          },
        },
        severity: {
          type: 'score',
          instructions: 'How severe is the customer impact?',
          criteria: ['No impact', 'Minor', 'Major', 'Critical'],
        },
      },
      null,
      2,
    ),
  )
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ kind: 'clef' | 'clairic'; answers: DecisionAnswer } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selected = models.find((m) => m.value === model)
  const isClairic = selected?.value === 'siora-cf-clairic'

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      let schema: unknown
      try {
        schema = JSON.parse(schemaText)
      } catch {
        setError('Schema must be valid JSON.')
        setRunning(false)
        return
      }
      if (!schema || typeof schema !== 'object' || Object.keys(schema).length === 0) {
        setError('Schema must be a non-empty object.')
        setRunning(false)
        return
      }
      if (!state.trim()) {
        setError('Enter a state.')
        setRunning(false)
        return
      }

      const body: Record<string, unknown> = { model, state }
      if (isClairic) {
        body.fields = schema
      } else {
        body.questions = schema
      }

      const res = await fetch('/api/admin/playground/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await res.json()) as {
        ok?: boolean
        kind?: 'clef' | 'clairic'
        answers?: DecisionAnswer
        error?: string
      }
      if (!res.ok || !data.ok) {
        setError(data.error ?? `Failed (${res.status})`)
      } else if (data.answers) {
        setResult({ kind: data.kind ?? 'clef', answers: data.answers })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setRunning(false)
    }
  }, [model, state, schemaText, isClairic])

  return (
    <Panel
      title={isClairic ? 'Clairic — extract fields' : 'Decision model — ask typed questions'}
      action={
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="flex items-center gap-1.5 rounded-xl bg-[var(--lagoon)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {running ? <Loader2Icon className="size-4 animate-spin" /> : <PlayIcon className="size-4" />}
          Run
        </button>
      }
    >
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <label htmlFor="playground-decision-model" className="text-xs font-medium text-muted-foreground">Model</label>
          <select
            id="playground-decision-model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-9 rounded-xl border border-[var(--line)]/40 bg-background px-3 text-sm outline-none"
          >
            {models.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} · {m.inputPrice}/M
                {m.vision ? ' · vision' : ''}
                {m.media ? ` · ${m.media}` : ''}
              </option>
            ))}
          </select>
          {selected && (
            <p className="-mt-1 text-xs text-muted-foreground">
              {selected.description} · {selected.contextWindow} ctx
            </p>
          )}

          <label htmlFor="playground-decision-state" className="text-xs font-medium text-muted-foreground">State</label>
          <textarea
            id="playground-decision-state"
            value={state}
            onChange={(e) => setState(e.target.value)}
            rows={3}
            className="rounded-xl border border-[var(--line)]/40 bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
          />

          <label htmlFor="playground-decision-schema" className="text-xs font-medium text-muted-foreground">
            {isClairic ? 'Fields (JSON)' : 'Questions (JSON)'}
          </label>
          <textarea
            id="playground-decision-schema"
            value={schemaText}
            onChange={(e) => setSchemaText(e.target.value)}
            rows={10}
            className="rounded-xl border border-[var(--line)]/40 bg-background p-3 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--lagoon)]/40"
          />

          {error && (
            <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex min-h-[260px] flex-col justify-center rounded-xl border border-[var(--line)]/40 bg-[var(--surface)]/40 p-3">
          {running ? (
            <Loading label="Running…" />
          ) : result ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">
                {result.kind === 'clairic' ? 'Clairic answers' : 'Clef answers'}
              </p>
              {Object.entries(result.answers).map(([id, ans]) => (
                <div
                  key={id}
                  className="rounded-lg border border-[var(--line)]/40 bg-background/60 p-3"
                >
                  <p className="text-xs font-medium">{id}</p>
                  <pre className="mt-1 break-all whitespace-pre-wrap font-mono text-xs text-muted-foreground">
                    {JSON.stringify(ans, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Result appears here.</p>
          )}
        </div>
      </div>
    </Panel>
  )
}