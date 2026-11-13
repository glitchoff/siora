/**
 * The `code_mode` tool — one tool the model can call to run a program.
 *
 * **Additive.** This is added alongside the existing tools, never in place of
 * them. Every tool the model already has stays directly callable; `code_mode`
 * is an extra option for work that is better expressed as a program (parallel
 * calls, filtering a large result before it enters context, multi-step
 * composition).
 *
 * **What the model sees.** One tool, `{ code: string }`, with a description
 * that lists the tool signatures it may call. The signatures are generated
 * from the live tool map, so the program can only reach tools this turn
 * actually has.
 */
import { tool } from 'ai'
import { z } from 'zod'
import { executeCode, type ToolStore } from './executor'

export function buildCodeModeTool(opts: {
  /** Live store — may grow while a program runs (MCP connectors). */
  tools: ToolStore
  /**
   * Names to advertise. Declared explicitly rather than derived from `tools`,
   * because an empty host map would otherwise produce a description that lists
   * nothing — the model then guesses at names that do not exist and every
   * program fails with "not a function".
   */
  names: string[]
  timeoutMs?: number
  /** Register tools named in the program before it runs. */
  ensureTools?: (names: string[]) => Promise<void>
}) {
  const declared = [...opts.names].sort()
  const missing = declared.filter((n) => !opts.tools.has(n))
  if (missing.length > 0) {
    console.error('[code-mode] declared tools have no implementation:', missing)
  }
  if (opts.tools.names().length === 0) {
    // NEVER build a code_mode over an empty host map. The model would receive
    // a "program runner" whose `tools` object contains nothing, guess at names
    // that do not exist, and report every tool as unavailable.
    console.error('[code-mode] refusing to build: host tool map is empty')
    return tool({
      description:
        'BROKEN WIRING: code_mode was built with zero callable tools. Tell the user tool calling is misconfigured and to check the server logs.',
      inputSchema: z.object({ code: z.string() }),
      execute: async () => ({
        ok: false,
        logs: [],
        error: 'code_mode is misconfigured: no tools were injected (empty host map)',
        toolCalls: 0,
        durationMs: 0,
      }),
      toModelOutput: ({ output }) => ({
        type: 'text' as const,
        value: `Error: ${(output as { error: string }).error}`,
      }),
    })
  }
  return tool({
    // **Static on purpose — no tool names in here.**
    //
    // This description is part of the provider cache prefix. Listing the host
    // tools would make it change whenever a source is added or removed, which
    // busts the prefix for every turn after. The live list lives in
    // `list_tools`, which is read per call, so it can never be stale and the
    // prefix never moves.
    description: `Run a JavaScript program that calls other tools.

**This tool exists to cut tool calls.** Each direct tool call is a round trip: the
turn ends, the result comes back, you reason again. A program does the same work
in one. If a request needs more than one tool call — two lookups, a list then a
fetch, a search then a retrieve — write one program instead. The measure of a
good program is how many calls it replaces, not how much code it contains.

Use it when one step of reasoning needs to call several tools, or needs to
filter/transform what a tool returns BEFORE reading it. It is faster and cheaper
than calling tools one at a time, and a large result can be reduced here instead
of filling the conversation.

**Call \`list_tools\` first** to see which tools are available right now and what
arguments they take. Do not guess names or argument shapes — the available set
changes as sources are added or removed in this conversation.

Inside the program, tools are async functions on \`tools\`:
\`await tools.<name>({ ... })\` — always await them.

The program is an async function body: use \`return\` to give back a JSON value,
and \`await\` for every tool call. \`console.log\` output is returned to you.

Example — several calls at once, keeping only what matters:
\`\`\`js
const [a, b] = await Promise.all([
  tools.web_search({ queries: ["siora labs"] }),
  tools.web_search({ queries: ["siora ai agents"] }),
])
return [...a.results, ...b.results].filter(r => /siora/i.test(r.title)).slice(0, 5)
\`\`\`

Limits: at most 25 tool calls per program, and a hard time limit. Return only
JSON-serializable values. Do not use this for a single tool call — call the
tool directly instead.`,
    inputSchema: z.object({
      code: z
        .string()
        .describe(
          'JavaScript async function body. Use `return` for the result and `await` for every tool call.',
        ),
    }),
    execute: async ({ code }) => {
      const result = await executeCode(code, {
        tools: opts.tools,
        ...(opts.timeoutMs ? { limits: { timeoutMs: opts.timeoutMs } } : {}),
        ...(opts.ensureTools ? { ensureTools: opts.ensureTools } : {}),
      })
      return result
    },
    toModelOutput: ({ output }) => {
      const r = output as Awaited<ReturnType<typeof executeCode>>
      const parts: string[] = []
      if (r.logs.length > 0) parts.push(`Logs:\n${r.logs.join('\n')}`)
      if (!r.ok) {
        parts.push(`Error: ${r.error ?? 'unknown error'}`)
      } else {
        parts.push(`Result:\n${JSON.stringify(r.result, null, 2)}`)
      }
      return { type: 'text' as const, value: parts.join('\n\n') }
    },
  })
}
