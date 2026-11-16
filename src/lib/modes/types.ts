/**
 * Mode/agent types — mirrors siora-chat's `agents/types.ts`.
 *
 * A mode = a named persona + tool budget + optional default model, runnable
 * as a chat. Agents are the first kind of mode; "mode-style" modes (model
 * council, etc.) slot in as the same unit.
 */
import type { UserContext } from '#/lib/ai/system'
import type { LucideIcon } from 'lucide-react'

export type ModeCategory =
  | 'general'
  | 'research'
  | 'code'
  | 'finance'
  | 'sports'
  | 'creative'
  | 'entertainment'
  | 'productivity'

/** Builds the mode's system prompt from user context. */
export type ModeInstructionsBuilder = (ctx: {
  user?: UserContext | null
}) => string

/** Resolves the mode's tool budget for a request. */
export type ModeToolsResolver = (opts: {
  userId?: string
  threadId?: string | null
  /** The active agent/mode id — for self-scoped schedule tooling. */
  agentId?: string
  /** Elicitation stream id (threadId) for approval-gated tool writes. */
  streamId?: string | null
  /** `false` omits memory tools (user turned memory off). */
  memoryEnabled?: boolean
  /**
   * The skills this request may load: the user's enabled set unioned with the
   * mode's bundled set (see `resolveModeSkills`). A resolver that forwards this
   * to `buildToolsFromNames` keeps the agent's skill surface narrow; one that
   * drops it silently falls back to every core skill.
   */
  enabledSkills?: import('#/lib/skills/catalog').SkillDef[]
  /** ISO-3166 alpha-2 from the edge — the regional default for web_search. */
  country?: string
  /**
   * The model this conversation resolved to. Tools that create work outliving
   * the turn inherit it — a schedule runs on the model the user is chatting
   * with, not the mode's default or the picker's first option.
   */
  modelSlug?: string
}) => Promise<{
  tools: import('ai').ToolSet
  toolsContext: Record<string, unknown>
  closeSandbox: () => Promise<void>
  /**
   * The sandbox session opened for this request, when the mode names a
   * `sandbox_*` tool. `prepareChatRequest` runs the mode's `capabilities.setup`
   * against it *before* the model's first tool call, so a resolver that drops
   * this field silently skips setup — the agent then hits an unprovisioned
   * container on its first sandbox call. Forward it.
   */
  sandboxSession?: import('#/lib/sandbox/session').SandboxSession
}>

/** A typed setup input an agent requires before it is usable (e.g. a chess username). */
export interface ModeInputSpec {
  /** Stable key, e.g. `username`. Stored on the binding/schedule `inputs`. */
  key: string
  /** Human label shown at setup, e.g. "Chess.com username". */
  label: string
  /** Short helper/placeholder text. */
  description?: string
  /** Constrain the value (free text by default). */
  options?: string[]
  required?: boolean
  /**
   * Widget to render. Defaults to `select` when `options` is set and `text`
   * otherwise, which is what every existing agent gets — so this stays
   * backward-compatible.
   *
   * - `text`     single-line input
   * - `textarea` multi-line (instructions, notes)
   * - `select`   single choice from `options`
   * - `multi`    several choices from `options`, stored comma-separated
   */
  kind?: 'text' | 'textarea' | 'select' | 'multi'
  /**
   * Offer a "detect automatically" choice first. Only meaningful for a `select`
   * whose options are region codes; the resolver fills it in at run time when
   * the stored value is the sentinel.
   */
  autoDetect?: boolean
}

/** Specialized schedule-action type an agent supports. `prompt` is implicit. */
export type ModeActionType = string

/** A credential an agent accepts in place of (or alongside) a connection. */
export interface ModeCredentialSpec {
  /** Stable key, namespaced per agent when stored. e.g. `token`. */
  key: string
  /** What the user is pasting, e.g. "GitHub personal access token". */
  label: string
  /** Where to get one. */
  hintText?: string
  hintUrl?: string
  /** Whether the agent is unusable without it. Defaults to false. */
  required?: boolean
  /**
   * How the credential is obtained.
   *
   * - `token` (default) — the user pastes a value. Stored write-only.
   * - `oauth` — a redirect flow; the token is minted, not typed. The agent does
   *   not hold the token itself: OAuth mints a normal MCP server row, and the
   *   existing refresh logic keeps it alive. `satisfies` is required, because
   *   the flow needs a catalogue entry to know the provider.
   *
   * Both kinds end in the same place — a healthy server row for `satisfies` —
   * so nothing downstream branches on how it was obtained.
   */
  kind?: 'token' | 'oauth'
  /**
   * A catalogue id this credential stands in for. Saving it provisions a
   * server row for that catalogue entry (auth `apikey`, header `Authorization`
   * with a `Bearer` prefix unless `headerName` says otherwise), so the agent's
   * MCP path works unchanged.
   */
  satisfies?: string
  /** Override the header the token is sent in. Defaults per `satisfies`. */
  headerName?: string
  /** Prefix for the header value, e.g. `Bearer `. Defaults to `Bearer ` for `satisfies`. */
  headerPrefix?: string
}

/** Capability metadata for a mode — connections, inputs, scheduling, execution. */
export interface ModeCapabilities {
  /**
   * MCP `catalogId`s this agent hard-requires (e.g. `['github']`). The agent is
   * unusable until the user's own connection for that catalogId is healthy.
   */
  connections?: string[]
  /**
   * MCP `catalogId`s this agent may use **if the user has them connected**, but
   * does not require. Used when a fixed-tool agent is useful with extra
   * sources — e.g. a research agent that reads GitHub when GitHub is present.
   *
   * The agent's MCP surface is exactly `connections ∪ connectors`: anything
   * else the user has connected stays out of reach, so a connector added for
   * one task cannot leak into an agent that never asked for it.
   *
   * Ignored when the mode is open (`allowMcp: true`), which keeps every
   * connector by design.
   */
  connectors?: string[]
  /**
   * Credentials this agent can use in place of a full MCP connection.
   *
   * The distinction the user actually cares about is not "did you add the app"
   * but "does the agent have what it needs". Someone may have no GitHub MCP
   * connection and still hold a GitHub token; an agent that needs GitHub should
   * accept either.
   *
   * A credential is stored write-only (`putSecret`, AES-256-GCM) and never
   * returned to the client. When it declares `satisfies`, saving it also
   * provisions a matching server row, so the agent reaches the tools through
   * the same path as any connection — one code path, not two.
   */
  credentials?: ModeCredentialSpec[]
  /** Typed setup inputs collected at setup and stored on the binding/schedule. */
  inputs?: ModeInputSpec[]
  /**
   * Skill ids this agent ships with. They are unioned with the user's enabled
   * skills for this mode's requests — never replacing them — so an agent that
   * depends on a skill keeps working when the user turns that skill off. The
   * skill still has to be seeded in R2.
   */
  skills?: string[]
  /**
   * What the sandbox needs before this agent can do its job.
   *
   * The container is one per thread and shared by every agent in it, so setup
   * runs *inside* that container once per thread — never a second container.
   * Most agents need none of this: the image already carries node, python,
   * ffmpeg and the document and data stacks. It exists for what the image
   * cannot know in advance — and for tools that only one agent uses, which are
   * installed here rather than baked into every sandbox (see
   * `prototype-deployer`'s `wrangler`/`vercel`).
   */
  setup?: {
    /** npm packages to install globally. */
    npm?: string[]
    /** pip packages, installed with `--break-system-packages`. */
    pip?: string[]
    /** apt packages. */
    apt?: string[]
    /** Skills that must be seeded in R2 before this agent can load them. */
    skills?: string[]
  }
  /** Scheduling capability — opt-in per agent (default false). */
  schedule?: {
    schedulable: boolean
    /** Specialized schedule-action types; `prompt` is always supported. */
    actions?: ModeActionType[]
    /**
     * Unattended output shape. A scheduled run has nobody to answer a
     * follow-up question, so the interactive persona ("ask what they want to
     * explore next") produces a message that reads as half-finished. When
     * present, the run renders this instead of the chat persona.
     * `sections` is the heading list the review must follow, in order.
     */
    persona?: {
      /** What this run is, in one line — e.g. "a daily review of today's games". */
      summary: string
      /** Fixed sections the output must contain, in order. */
      sections?: string[]
    }
  }
  /** Execution shape. `council` is deferred (type only, unused for now). */
  execution?: 'single' | 'council'
  /**
   * Step budget for the agent's own turn — how many model→tool→model rounds it
   * may take before it must answer. Omitted = the global `MAX_STEPS`.
   *
   * A sealed agent (newspaper) needs a large budget; a reader like the council
   * synthesizer needs a small one. This is the per-agent knob; see TICKET-077
   * for the fuller model (tool allow-lists, per-agent sandbox/MCP policy).
   */
  maxSteps?: number
}

/** The config half of a mode — everything that lives in `agent.ts`. */
export interface ModeConfig {
  id: string
  name: string
  tagline: string
  description: string
  /** Tailwind gradient classes for the avatar chip. */
  gradient: string
  /** Lucide icon shown in the avatar chip and catalogue card. */
  icon: LucideIcon
  category: ModeCategory
  /** Default Siora model slug; undefined = user's selected model. */
  model?: string
  /** Granular tool names this mode may call. Empty = the fixed chat budget. */
  tools: string[]
  /** When true, tools come from the fixed chat budget, not `tools`. */
  sourcesFromUser?: boolean
  /** When a mode has a fixed tool list, it is sealed from MCP apps. */
  allowMcp?: boolean
  /** Hidden from the picker/catalogue — the implicit default on /c/*. */
  main?: boolean
  /**
   * Hidden from the picker, catalogue and `getActiveModes`, but still fully
   * resolvable by id. Use for an agent that is being retired or is not ready
   * to show: existing threads and schedules keep working, nothing new can
   * start one. Unlike `main`, it does not mean "the default mode".
   */
  hidden?: boolean
  /** Starter prompts shown on the catalogue. */
  suggestions: string[]
  /**
   * The prompt the first-screen entry point sends on one click.
   *
   * Written as a job the user wants done, not a description of the agent. This
   * is the only copy most visitors will ever read about the agent, so it has to
   * stand on its own: no setup values (the newspaper, for example, works
   * without a masthead because the input has a default).
   *
   * Absent = the agent is not offered on the first screen.
   */
  starterPrompt?: string
  /** Custom system-prompt builder. Falls back to the standard prompt. */
  buildInstructions?: ModeInstructionsBuilder
  /** Tool-budget resolver. Falls back to the standard source-based path. */
  resolveTools?: ModeToolsResolver
  /** Capability metadata — connections, inputs, scheduling, execution. */
  capabilities?: ModeCapabilities
}

export const MODE_CATEGORY_LABEL: Record<ModeCategory, string> = {
  general: 'General',
  research: 'Research',
  code: 'Code',
  finance: 'Finance',
  sports: 'Sports',
  creative: 'Creative',
  entertainment: 'Entertainment',
  productivity: 'Productivity',
}