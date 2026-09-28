/**
 * Server-side logger with Next.js-style DX.
 *
 * - Logging is gated per-category by `devConfig.logs[<category>]`.
 * - `info`/`debug` are dev-only (respect `isDev`); `warn`/`error` always print so
 *   production problems are never silently swallowed.
 * - Objects are pretty-printed (JSON) instead of the opaque `[object Object]`.
 * - `scope` adds a tag like `[mcp:batch]` for grepping.
 * - A request logger attaches method, path and wall-clock duration.
 */
import { devConfig } from '#/lib/dev-config'

const isDev = process.env.NODE_ENV !== 'production'

type LogLevel = 'info' | 'debug' | 'warn' | 'error'

const categoryEnabled = (category: string): boolean => !!devConfig.logs[category]

function stringify(value: unknown): string {
  if (value instanceof Error) return value.stack ?? value.message
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null) {
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

function write(level: LogLevel, prefix: string, args: unknown[]): void {
  const line = [prefix, ...args.map(stringify)].join(' ')
  switch (level) {
    case 'warn':
      console.warn(line)
      break
    case 'error':
      console.error(line)
      break
    case 'debug':
      console.debug(line)
      break
    default:
      console.log(line)
  }
}

export function createLogger(category: string, scope?: string) {
  const enabled = categoryEnabled(category)
  const prefix = scope ? `[${category}:${scope}]` : `[${category}]`

  const emit = (level: LogLevel, args: unknown[]) => {
    if (level === 'warn' || level === 'error') {
      write(level, prefix, args)
      return
    }
    // info/debug are dev-gated.
    if (isDev && enabled) write(level, prefix, args)
  }

  return {
    info: (...args: unknown[]) => emit('info', args),
    debug: (...args: unknown[]) => emit('debug', args),
    warn: (...args: unknown[]) => emit('warn', args),
    error: (...args: unknown[]) => emit('error', args),
  }
}

export interface RequestLog {
  method: string
  path: string
  status: number
  durationMs: number
}

/**
 * Wrap an API handler with request logging + timing.
 *
 *   const log = createLogger('mcp', 'batch')
 *   return withRequestLog(log, 'PATCH', '/api/mcp/servers/batch', async () => { ... })
 */
export async function withRequestLog(
  log: ReturnType<typeof createLogger>,
  method: string,
  path: string,
  fn: () => Promise<Response>,
): Promise<Response> {
  const start = Date.now()
  try {
    const response = await fn()
    log.info({ method, path, status: response.status, durationMs: Date.now() - start })
    return response
  } catch (error) {
    log.error({ method, path, status: 500, durationMs: Date.now() - start }, error)
    return Response.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}