/**
 * Image-generation model catalog + generator.
 *
 * One self-contained module: the catalog (what a picker/gate would show) plus a
 * ready-to-use `generateImageAsset` that calls the `AI` binding directly, and a
 * `saveImageToR2` helper that persists the bytes and returns a public URL.
 *
 * ── Why `AI.run` and not the AI SDK `generateImage` ──
 *
 * The `workers-ai-provider` image model (`WorkersAIImageModel.doGenerate`)
 * builds a flat JSON `inputs` object (`{ prompt, width, height, seed }`) and
 * does NOT forward `providerOptions`. That breaks two of our transports:
 *   - **multipart** models (Flux 2 Klein/Dev) require `{ multipart: { body,
 *     contentType } }` — a flat body is rejected ("required properties at '/'
 *     are 'multipart'").
 *   - the per-model schemas differ too much (Flux 1 Schnell has no
 *     width/height; Phoenix/Lucid use `num_steps`/`guidance`) for one generic
 *     JSON shape.
 *
 * So this module drives the `AI` binding directly, with an explicit **transport**
 * per model. The catalog is the extension point: adding a new model (e.g.
 * Mirai) is just a new entry with its transport + input-builder.
 *
 * ── R2 ──
 *
 * `saveImageToR2` writes to `admin/play/<uuid>.png` and returns a URL. The R2
 * bucket is NOT public at `api.sioralabs.com`, so the default returns the key
 * and the caller serves bytes via a gated route (see `/api/admin/play/$key`).
 * When a public R2 URL/domain is configured it returns the direct object URL.
 */
import { getBindings } from '#/lib/bindings'
import { assertWorkersAiEnabled } from './workers-ai-flag.ts'

/** How a model's input is sent to `AI.run`. */
export type ImageTransport = 'multipart' | 'json'

/** A catalog entry for one Workers AI image model. */
export interface ImageModelInfo {
  /** Stable slug — the wire identifier. */
  value: string
  label: string
  description: string
  /** Human-readable provider name. */
  provider: string
  /** Lowercase provider ID (logo slug convention). */
  providerId: string
  /** The Workers AI model id passed to `AI.run`. */
  modelId: string
  /** Plan tier gating (defaults to free). */
  tier?: 'free' | 'pro' | 'max'
  /** Human-readable published dollar pricing. */
  price: string
  /** Accepts reference image(s) for editing. */
  editing?: boolean
  /** Body transport: multipart form-data or plain JSON. */
  transport: ImageTransport
  /** JSON-only: an explicit list of allowed input keys, to satisfy
   *  `additionalProperties: false` schemas (e.g. Flux 1 Schnell). */
  jsonKeys?: string[]
}

export const IMAGE_MODELS: ImageModelInfo[] = [
  {
    value: 'siora-cf-flux-2-klein-4b',
    label: 'Flux 2 Klein 4B',
    description: 'Ultra-fast distilled image model (gen + edit, fixed 4 steps)',
    provider: 'Black Forest Labs',
    providerId: 'black-forest-labs',
    modelId: '@cf/black-forest-labs/flux-2-klein-4b',
    tier: 'free',
    price: '$0.000059 input tile / $0.000287 output tile',
    editing: true,
    transport: 'multipart',
  },
  {
    value: 'siora-cf-flux-2-klein-9b',
    label: 'Flux 2 Klein 9B',
    description: 'High-quality distilled image model (gen + edit)',
    provider: 'Black Forest Labs',
    providerId: 'black-forest-labs',
    modelId: '@cf/black-forest-labs/flux-2-klein-9b',
    tier: 'pro',
    price: '$0.015 first MP / $0.002 subsequent MP / $0.002 input MP',
    editing: true,
    transport: 'multipart',
  },
  {
    value: 'siora-cf-flux-2-dev',
    label: 'Flux 2 Dev',
    description: 'Flux 2 dev model (gen + edit, up to 4 input images)',
    provider: 'Black Forest Labs',
    providerId: 'black-forest-labs',
    modelId: '@cf/black-forest-labs/flux-2-dev',
    price: '$0.00021 input tile·step / $0.00041 output tile·step',
    editing: true,
    transport: 'multipart',
  },
  {
    value: 'siora-cf-flux-1-schnell',
    label: 'Flux 1 Schnell',
    description: 'Fast Flux image model',
    provider: 'Black Forest Labs',
    providerId: 'black-forest-labs',
    modelId: '@cf/black-forest-labs/flux-1-schnell',
    tier: 'free',
    price: '$0.0000528 / 512x512 tile · $0.0001056 / step',
    transport: 'json',
    jsonKeys: ['prompt', 'steps'],
  },
  {
    value: 'siora-cf-phoenix-1.0',
    label: 'Phoenix 1.0',
    description: "Leonardo's prompt-adherent image model",
    provider: 'Leonardo',
    providerId: 'leonardo',
    modelId: '@cf/leonardo/phoenix-1.0',
    tier: 'pro',
    price: '$0.00583 / 512x512 tile · $0.00011 / step',
    transport: 'json',
    jsonKeys: [
      'prompt',
      'guidance',
      'seed',
      'height',
      'width',
      'num_steps',
      'negative_prompt',
    ],
  },
  {
    value: 'siora-cf-lucid-origin',
    label: 'Lucid Origin',
    description: 'Leonardo image model',
    provider: 'Leonardo',
    providerId: 'leonardo',
    modelId: '@cf/leonardo/lucid-origin',
    tier: 'pro',
    price: '$0.006996 / 512x512 tile · $0.000132 / step',
    transport: 'json',
    jsonKeys: ['prompt', 'guidance', 'seed', 'height', 'width', 'num_steps', 'steps'],
  },
]

export function getImageModelBySlug(
  slug: string | null | undefined,
): ImageModelInfo | undefined {
  if (!slug) return undefined
  return IMAGE_MODELS.find((m) => m.value === slug)
}

export function getImageModelOrDefault(slug: string | null | undefined): ImageModelInfo {
  return getImageModelBySlug(slug) ?? IMAGE_MODELS[0]
}

export const DEFAULT_IMAGE_MODEL = 'siora-cf-flux-2-klein-4b'

/** A reference image for editing (multipart models accept up to 4). */
export interface ReferenceImage {
  /** Bytes of the image. */
  data: ArrayBuffer | Uint8Array
  /** MIME type, e.g. image/png. */
  mimeType?: string
}

export interface GenerateImageOptions {
  slug?: string | null
  prompt: string
  /** Size as "{width}x{height}". Applied only where the model supports it. */
  size?: string
  /** Number of diffusion steps (multipart models / Flux 1 Schnell). */
  steps?: number
  seed?: number
  /** Editing reference images (up to 4). Only supported by editing models. */
  images?: ReferenceImage[]
  /** Negative prompt (Phoenix only). */
  negativePrompt?: string
  /** Guidance scale (Phoenix / Lucid only). */
  guidance?: number
}

export interface GeneratedImage {
  base64: string
  uint8Array: Uint8Array
  mimeType?: string
}

/** Build the JSON input body for a `json` transport model, honoring its
 *  `additionalProperties: false` schema. */
function buildJsonInput(info: ImageModelInfo, o: GenerateImageOptions): Record<string, unknown> {
  const keys = info.jsonKeys ?? []
  const input: Record<string, unknown> = {}
  const set = (k: string, v: unknown) => {
    if (v !== undefined && keys.includes(k)) input[k] = v
  }
  set('prompt', o.prompt)
  if (o.size) {
    const [w, h] = o.size.split('x')
    set('width', Number(w))
    set('height', Number(h))
  }
  set('steps', o.steps)
  set('num_steps', o.steps)
  set('seed', o.seed)
  set('negative_prompt', o.negativePrompt)
  set('guidance', o.guidance)
  return input
}

/** Build a multipart FormData body for Flux 2-family models.
 *
 * The binding requires the multipart body to be an already-encoded stream with
 * a proper boundary — passing a raw `FormData` object yields "Missing boundary
 * in multipart". The CF-documented pattern is to wrap the FormData in a dummy
 * Request so the runtime encodes it (with boundary + content-type), then pass
 * its body stream + content-type to `AI.run`. */
function buildMultipartBody(
  o: GenerateImageOptions,
): { body: ReadableStream; contentType: string } {
  const form = new FormData()
  form.append('prompt', o.prompt)
  if (o.size) {
    const [w, h] = o.size.split('x')
    if (w) form.append('width', String(Number(w)))
    if (h) form.append('height', String(Number(h)))
  }
  if (o.steps !== undefined) form.append('steps', String(o.steps))
  if (o.seed !== undefined) form.append('seed', String(o.seed))
  // Editing reference images are appended as input_image_N (up to 4).
  if (o.images?.length) {
    o.images.slice(0, 4).forEach((img, i) => {
      const bytes = toArrayBuffer(img.data)
      form.append(`input_image_${i}`, new Blob([bytes], { type: img.mimeType ?? 'image/png' }))
    })
  }
  const formRequest = new Request('http://dummy', { method: 'POST', body: form })
  const body = formRequest.body as ReadableStream
  const contentType = formRequest.headers.get('content-type') ?? 'multipart/form-data'
  return { body, contentType }
}

/**
 * Generate an image via the `AI` binding. Multipart models (Flux 2 family) use
 * a FormData body; json models (Flux 1 Schnell, Phoenix, Lucid) use a typed
 * JSON body. Returns the decoded bytes plus the raw base64.
 */
export async function generateImageAsset(
  options: GenerateImageOptions,
): Promise<GeneratedImage> {
  // Same hard flag as chat: image generation is a Workers AI bill too.
  assertWorkersAiEnabled('generateImageAsset')
  const info = getImageModelOrDefault(options.slug)
  const bindings = await getBindings()
  if (!bindings.AI) throw new Error('generateImageAsset requires the AI binding')

  let out: Record<string, unknown>
  if (info.transport === 'multipart') {
    const { body, contentType } = buildMultipartBody(options)
    const input = { multipart: { body, contentType } }
    out = await bindings.AI.run(info.modelId, input as Record<string, unknown>)
  } else {
    const input = buildJsonInput(info, options)
    out = await bindings.AI.run(info.modelId, input)
  }

  const base64 = out?.image
  if (typeof base64 !== 'string' || !base64) {
    throw new Error(`Image model ${info.value} returned no image`)
  }
  const uint8Array = base64ToUint8Array(base64)
  return { base64, uint8Array, mimeType: 'image/png' }
}

export interface SavedImage {
  /** Object key in R2. */
  key: string
  /** Filename only (for the gated serve route). */
  filename: string
}

/**
 * Persist generated image bytes to R2 under `admin/play/<uuid>.png` and return
 * the object key + filename.
 *
 * The caller serves bytes through the gated route `/api/admin/play/<filename>`
 * (see `src/routes/api/admin/play`), which reads from the same R2 instance the
 * Worker uses — so it works in both local dev (miniflare R2 emulator) and
 * production. A direct public-object URL is NOT used because the public host
 * (`R2_PUBLIC_URL`) does not expose these objects.
 */
export async function saveImageToR2(
  uint8Array: Uint8Array,
  mimeType?: string,
): Promise<SavedImage> {
  const bindings = await getBindings()
  if (!bindings.R2) throw new Error('saveImageToR2 requires the R2 binding')

  const key = `admin/play/${crypto.randomUUID()}.png`
  await bindings.R2.put(key, uint8Array, {
    httpMetadata: { contentType: mimeType ?? 'image/png' },
  })

  const filename = key.split('/').pop() ?? ''
  return {
    key,
    filename,
  }
}

/** Decode a base64 string (with or without a data: prefix) to bytes. */
function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.includes('base64,') ? b64.split('base64,')[1] : b64
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Normalize a reference-image buffer to an ArrayBuffer for the Blob. */
function toArrayBuffer(data: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (data instanceof Uint8Array) {
    // Copy into a fresh buffer so its type is exactly ArrayBuffer (BlobPart
    // rejects Uint8Array<ArrayBufferLike> / SharedArrayBuffer).
    return data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength,
    ) as ArrayBuffer
  }
  return data
}