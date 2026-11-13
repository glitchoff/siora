/**
 * `list_tools` — the model asks what a tool takes, instead of us guessing.
 *
 * **Why this exists.** Code mode gives the model a program that can call tools
 * by name. Names alone are not enough: it has to know the argument shape, or it
 * writes `{ query }` where the tool wants `{ queries }`. The two ways to solve
 * that are to inline every signature into the `code_mode` description (costly,
 * and repeated on every request) or to let the model ask on demand.
 *
 * On demand is the same rule the search-syntax tool follows: declare the
 * grammar, do not inline it. One tool the model calls only when it needs to
 * know a shape costs nothing on the turns it does not.
 *
 * **Rendered from the live Zod schemas**, never from a hand-written table, so
 * it cannot drift from the implementation.
 */
import { tool } from 'ai'
import { z } from 'zod'

export interface SchemaEntry {
  /** The tool's own description, first line only — what it is for. */
  description: string
  /** Compact signature, e.g. `web_search({ queries: string[], ... })`. */
  signature: string
}

/** Render one Zod schema as a compact `{ key: type }` argument list. */
function renderShape(shape: Record<string, z.ZodType>): string {
  const parts = Object.entries(shape).map(([key, field]) => {
    const optional = field.isOptional()
    const type = describeType(field)
    const def = (field as { _def?: { defaultValue?: () => unknown } })._def
    const hasDefault = typeof def?.defaultValue === 'function'
    const suffix = hasDefault ? '?' : optional ? '?' : ''
    return `${key}${suffix}: ${type}`
  })
  return `{ ${parts.join(', ')} }`
}

/** Best-effort short type name for a Zod field. Deliberately lossy. */
function describeType(field: z.ZodType): string {
  let node: any = field
  // Unwrap wrappers that do not change the value's shape for the caller.
  for (let i = 0; i < 8; i++) {
    const type = node?._def?.typeName ?? node?.type
    if (type === 'optional' || type === 'nullable' || type === 'default') {
      node = node._def?.innerType ?? node
      continue
    }
    if (type === 'effects') {
      node = node._def?.schema ?? node
      continue
    }
    break
  }

  const type = node?._def?.typeName ?? node?.type
  switch (type) {
    case 'string':
      return 'string'
    case 'number':
    case 'nan':
      return 'number'
    case 'boolean':
      return 'boolean'
    case 'bigint':
      return 'bigint'
    case 'date':
      return 'Date'
    case 'enum': {
      const values = node._def?.values ?? node._def?.entries
      const list = Array.isArray(values) ? values : Object.keys(values ?? {})
      return list.map((v: unknown) => JSON.stringify(v)).join(' | ')
    }
    case 'literal':
      return JSON.stringify(node._def?.value)
    case 'array': {
      const inner = node._def?.element ?? node._def?.type
      return `${inner ? describeType(inner) : 'unknown'}[]`
    }
    case 'object':
      return 'object'
    case 'record':
      return 'Record<string, unknown>'
    case 'union': {
      const options = node._def?.options ?? []
      return options.map((o: z.ZodType) => describeType(o)).join(' | ')
    }
    default:
      return 'unknown'
  }
}

/** Build the schema entry for one tool, from its live definition. */
function entryFor(name: string, t: unknown): SchemaEntry | null {
  const def = t as {
    description?: string
    inputSchema?: unknown
  }
  const schema = def.inputSchema
  if (!schema || typeof schema !== 'object') return null

  const shape = (schema as { shape?: Record<string, z.ZodType> }).shape
  if (!shape) return null

  const firstLine = (def.description ?? '').split('\n')[0]?.trim() ?? ''
  return {
    description: firstLine,
    signature: `${name}(${renderShape(shape)})`,
  }
}

/**
 * The tool. `entries` is built once from the live tool map, so this never
 * advertises a tool the turn does not have.
 */
export function buildInspectSchemaTool(
  tools: Record<string, unknown>,
  /**
   * Names to advertise even if they are absent from `tools`, and a fallback
   * source for their schema. Without this, an empty host map produces
   * `available: []` and the model has nothing to ask about — the failure mode
   * that made `inspect_schema` useless.
   */
  declared: string[] = [],
  /** Where to look up a schema when `tools` has no entry for a name. */
  fallback?: Record<string, unknown>,
  /**
   * MCP inspection. Supplied by the caller when the user has connectors; the
   * model reaches it as `list_tools({ type: "mcp" })` rather than through a
   * second tool, so there is one answer to "what can I call, and how?".
   *
   * Request-scoped by contract: whatever it connects to lives only for this
   * turn. Nothing here may persist across requests.
   */
  inspectMcp?: (id?: string, query?: string) => Promise<unknown>,
) {
  const entries: Record<string, SchemaEntry> = {}
  const candidates = new Set([...Object.keys(tools), ...declared])
  for (const name of candidates) {
    const source = tools[name] ?? fallback?.[name]
    const entry = entryFor(name, source)
    if (entry) entries[name] = entry
  }

  return {
    tool: tool({
      // Static on purpose: no tool names in the description, because this text
      // is part of the cache prefix and the available set changes with sources.
      description: `List the tools you can call right now, with their exact arguments.

Call this before writing a code_mode program if you are not certain what is
available or what arguments a tool takes. Cheap, and better than guessing — a
wrong argument name fails the call.

Ask for several at once. Returns each tool's signature and one-line purpose,
plus the full list of what exists.

Two things that save round trips:

- **Probe in one program, not one turn per call.** When you are unsure of
  argument names, write a single code_mode program that calls each candidate
  inside try/catch and returns the errors. Errors are information: a message
  like "project_id is required" names the fix. Reading them together beats
  discovering them one failed turn at a time.
- **An empty argument list (\`{}\`) means "not reported", not "takes no
  arguments".** Some connectors do not publish shapes. Try the call with the
  scope identifier the connector needs (a project, workspace, repo, or account
  id) before concluding a tool does not exist — the listing is capped, the
  tool is not.

Once a connector's tools are listed here, call them from inside a code_mode
program rather than directly: chain the calls, and return only the fields the
answer needs instead of the raw payload.`,
      inputSchema: z.object({
        type: z
          .enum(['tools', 'mcp'])
          .optional()
          .default('tools')
          .describe(
            'What to inspect. "tools" (default) lists regular tools. "mcp" lists MCP connectors — pass id for one connector\'s tools and arguments, omit it for every connector.',
          ),
        id: z
          .string()
          .optional()
          .describe('Connector id, for type "mcp". Omit to list every connected app.'),
        query: z
          .string()
          .optional()
          .describe(
            'For type "mcp": search a connector\'s tools by what they do, e.g. "get database tables", "run sql", "list branches". Words are matched against both name and description, so plain language works where the exact tool name would not. Returns the 5 best matches. Every tool stays callable regardless — this only limits what is listed.',
          ),
        tools: z
          .array(z.string())
          .optional()
          .describe(
            'Tool names to inspect, for type "tools". Omit this to list every available tool with its signature.',
          ),
      }),
      execute: async ({ type, id, query, tools: requested }) => {
        // MCP is a different catalogue with a different answer shape, and it
        // needs a live connection — so it delegates rather than merging into
        // `entries`, which is a snapshot taken before any connector connected.
        //
        // The delegate ALSO registers the connector's tools into the live host
        // map, which is what makes `tools.mcp_<app>_<tool>(...)` callable on the
        // next line of the same program.
        if (type === 'mcp') {
          if (!inspectMcp) {
            return {
              error:
                'No MCP connectors are available in this conversation. Connect one in Apps first.',
            }
          }
          return inspectMcp(id, query)
        }

        const wanted = requested && requested.length > 0 ? requested : Object.keys(entries)
        const found: Record<string, SchemaEntry> = {}
        const missing: string[] = []
        for (const name of wanted) {
          const entry = entries[name]
          if (entry) found[name] = entry
          else missing.push(name)
        }
        return {
          found,
          missing,
          // The callable list, independent of schema-rendering success: a tool
          // whose schema fails to render is still callable, and reporting it
          // only when rendering worked is how a name appeared as both
          // "missing" and "available" at once.
          available: declared,
        }
      },
      toModelOutput: ({ output }) => {
        const out = output as Record<string, unknown>

        // MCP shapes: a connector index, one connector's tools, or an error.
        if (Array.isArray(out.connectors)) {
          const list = (out.connectors as { id: string; name: string }[])
            .map((c) => `- ${c.name} — id: ${c.id}`)
            .join('\n')
          return {
            type: 'text' as const,
            value: `Connected apps:\n${list}\n\nCall list_tools({ type: "mcp", id: "<id>" }) for that connector's tools and arguments.`,
          }
        }
        if (Array.isArray(out.tools)) {
          const tools = out.tools as { name: string; description?: string; arguments?: string }[]
          const body = tools
            .map((t) => `${t.name}(${t.arguments ?? '{}'})\n  — ${t.description ?? ''}`)
            .join('\n\n')
          return {
            type: 'text' as const,
            value: `${String(out.name ?? 'Connector')} — ${tools.length} tools, callable now as \`tools.<name>\`:\n\n${body}`,
          }
        }
        if (typeof out.error === 'string') {
          return { type: 'text' as const, value: `Error: ${out.error}` }
        }

        const { found, missing, available } = output as {
          found: Record<string, SchemaEntry>
          missing: string[]
          available: string[]
        }
        const lines = Object.values(found).map(
          (e) => `${e.signature}\n  — ${e.description}`,
        )
        if (missing.length > 0) {
          lines.push(
            `Not found: ${missing.join(', ')}. Available: ${available.join(', ')}`,
          )
        }
        return {
          type: 'text' as const,
          value: lines.length > 0 ? lines.join('\n\n') : 'No matching tools.',
        }
      },
    }),
    /** Entries exposed so a program can read a shape without a round trip. */
    entries,
  }
}
