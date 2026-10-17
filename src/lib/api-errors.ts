/**
 * Typed API errors shared by the server routes and the chat UI.
 *
 * The AI SDK transport puts a non-2xx response *body* into `error.message`, so a
 * bare `Response.json({ error })` reaches the user as raw JSON. Every rejection we
 * want a human message for therefore carries a stable `code`, and the client maps
 * that code to copy plus an action instead of printing the payload.
 *
 * Add a code here rather than inventing an ad-hoc string: the client only knows how
 * to present codes it has a message for.
 */

export const API_ERROR_CODES = {
  /** Signed-out caller exceeded the guest IP rate limit. */
  ANON_RATE_LIMIT: 'ANON_RATE_LIMIT',
  /** A route that requires an account was hit by a guest. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Feature or plan gate. */
  FORBIDDEN: 'FORBIDDEN',
  /** The requested chat model needs a higher plan tier than the caller has. */
  MODEL_TIER: 'MODEL_TIER',
  /** Provider rejected the request (credits, quota, model unavailable). */
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  /** Anything unclassified. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES]

/** The JSON body every error response uses. */
export interface ApiErrorBody {
  error: string
  code?: ApiErrorCode
  /** Unix ms, when the caller can retry (rate limits). */
  reset?: number
}

/** Builds a JSON error Response with the shared shape and content type. */
export function apiError(
  message: string,
  status: number,
  opts: { code?: ApiErrorCode; reset?: number; headers?: Record<string, string> } = {},
): Response {
  const body: ApiErrorBody = {
    error: message,
    ...(opts.code ? { code: opts.code } : {}),
    ...(opts.reset ? { reset: opts.reset } : {}),
  }
  return Response.json(body, {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.reset ? { 'x-ratelimit-reset': String(opts.reset) } : {}),
      ...(opts.headers ?? {}),
    },
  })
}

export interface PresentedError {
  /** Short line — the toast title. */
  title: string
  /** Optional second line with detail or a way forward. */
  description?: string
  /** Label for a recovery action, if there is one. */
  action?: { label: string; href?: string }
}

const MESSAGES: Partial<Record<ApiErrorCode, PresentedError>> = {
  ANON_RATE_LIMIT: {
    title: 'Guest limit reached',
    description: 'Sign in to keep chatting without limits.',
    action: { label: 'Sign in', href: '/login' },
  },
  UNAUTHENTICATED: {
    title: 'Sign in to continue',
    description: 'This action needs an account.',
    action: { label: 'Sign in', href: '/login' },
  },
  FORBIDDEN: { title: 'Not available on your plan' },
  MODEL_TIER: {
    title: 'This model is Pro-only',
    description: 'Upgrade to Pro to use it, or pick a free model.',
    action: { label: 'Upgrade', href: '/pricing' },
  },
}

/** Message for a code, falling back to a generic one. */
export function presentApiError(code: ApiErrorCode | undefined): PresentedError {
  if (code && MESSAGES[code]) return MESSAGES[code]!
  return { title: 'Something went wrong' }
}

/**
 * Best-effort extraction of an {@link ApiErrorBody} from whatever the transport
 * threw. The SDK surfaces the response body as the error message, but it may also
 * be a real `Error`, or already-parsed JSON, so try each in turn.
 */
export function parseApiError(raw: unknown): ApiErrorBody | null {
  if (!raw) return null
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    if (typeof o.error === 'string') {
      return {
        error: o.error,
        ...(typeof o.code === 'string' ? { code: o.code as ApiErrorCode } : {}),
        ...(typeof o.reset === 'number' ? { reset: o.reset } : {}),
      }
    }
    // An Error carrying the body in a property.
    const body = (o as { responseBody?: unknown }).responseBody
    if (body !== undefined) return parseApiError(body)
    const message = (o as { message?: unknown }).message
    if (typeof message === 'string') return parseApiError(message)
    return null
  }

  if (typeof raw !== 'string') return null

  const text = raw.trim()
  if (!text.startsWith('{')) {
    return { error: text }
  }
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    if (typeof parsed.error === 'string') {
      return {
        error: parsed.error,
        ...(typeof parsed.code === 'string' ? { code: parsed.code as ApiErrorCode } : {}),
        ...(typeof parsed.reset === 'number' ? { reset: parsed.reset } : {}),
      }
    }
  } catch {
    // Not JSON after all — fall through and treat it as a plain message.
  }
  return { error: text }
}
