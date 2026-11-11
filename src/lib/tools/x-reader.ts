/**
 * X reader — public X posts through teapawt (nitter.cf).
 *
 * A built-in tool rather than an MCP connector, on purpose. The endpoint needs
 * no auth, exposes exactly three functions, and is useless as a general
 * connector: making it one meant every user had to add a connection before an
 * agent could read a timeline, and the agent's own job (finding conversations)
 * was blocked on a setup step that had nothing to do with the user's account.
 *
 * The catalogue still carries teapawt for anyone who wants it as a connector.
 * This is the path that needs no setup at all.
 *
 * Read-only. There is no post, reply or like function, and there will not be:
 * the underlying service cannot publish, so an agent that implied it could
 * would be lying. Drafts go to the user to paste.
 */
import { tool } from 'ai'
import { z } from 'zod'

const ENDPOINT = process.env.X_READER_URL ?? 'https://nitter.cf/mcp'
const TIMEOUT_MS = 20_000

interface McpToolResult {
  text: string
  error: boolean
}

/**
 * Call one tool on the MCP endpoint over plain HTTP.
 *
 * The server speaks Streamable HTTP and answers either as JSON or as an SSE
 * stream depending on how it feels; take the last `data:` line when it does the
 * latter. This is the same parsing `scripts/probe-mcp.ts` relies on, kept small
 * so the tool has no dependency on the MCP client stack.
 */
async function callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
      signal: controller.signal,
    })

    const raw = await res.text()
    const payload = raw.trim().startsWith('{')
      ? raw
      : raw
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .filter(Boolean)
          .pop()

    if (!payload) {
      return { text: `The X reader returned an empty response (HTTP ${res.status}).`, error: true }
    }

    const body = JSON.parse(payload) as {
      error?: { message?: string }
      result?: { content?: { type: string; text?: string }[]; isError?: boolean }
    }
    if (body.error) return { text: body.error.message ?? 'X reader error', error: true }

    const text = (body.result?.content ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string)
      .join('\n')
      .trim()

    if (!text) return { text: 'The X reader returned no content for that request.', error: true }

    // The service answers rate limits with a 200 and a sentence about the
    // checkbox. Surface it plainly so the model stops retrying and switches to
    // reading a named account instead.
    const rateLimited = /requires the checkbox|search pass|rate.?limit/i.test(text)
    return { text, error: rateLimited }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { text: `Could not reach the X reader: ${message}`, error: true }
  } finally {
    clearTimeout(timer)
  }
}

/** Shape the result as the text the model reads, with a clear failure prefix. */
function present(result: McpToolResult, what: string) {
  if (result.error) {
    return {
      ok: false as const,
      error: result.text,
      hint: /checkbox|search pass/i.test(result.text)
        ? 'Search is rate-limited on this instance. Read a named account with read_x_profile instead, or use web_search.'
        : `Could not ${what}.`,
    }
  }
  return { ok: true as const, posts: result.text }
}

export const readXProfileTool = tool({
  description:
    'Read a public X (Twitter) account and its recent posts. Use this before drafting a reply to someone, and to learn how a person writes. No account or API key needed. Returns the posts with their status URLs.',
  inputSchema: z.object({
    username: z.string().describe('The handle, with or without the leading @.'),
  }),
  execute: async ({ username }) => {
    const clean = username.trim().replace(/^@/, '')
    const result = await callTool('get_profile', { username: clean })
    return present(result, `read @${clean}`)
  },
})

export const readXPostTool = tool({
  description:
    'Read one public X (Twitter) post and its replies by numeric status id. Use when you need the full text of a post before replying to it, or to see what people already said.',
  inputSchema: z.object({
    id: z.string().describe('The numeric status id from a post URL.'),
  }),
  execute: async ({ id }) => {
    const result = await callTool('get_post', { id: id.trim() })
    return present(result, `read post ${id}`)
  },
})

export const searchXPostsTool = tool({
  description:
    'Search public X (Twitter) posts. Query can include words, #hashtags, or from:username. Rate-limited per IP on the underlying instance — when it fails with a rate-limit message, do not retry: read a named account with read_x_profile instead.',
  inputSchema: z.object({
    query: z.string().describe('Search query, e.g. "claude code" or "from:simonw agents".'),
  }),
  execute: async ({ query }) => {
    const result = await callTool('search_posts', { query: query.trim() })
    return present(result, `search for "${query}"`)
  },
})
