/**
 * Mode/agent types — mirrors siora-chat's `agents/types.ts`.
 *
 * A mode = a named persona + tool budget + optional default model, runnable
 * as a chat. Agents are the first kind of mode; "mode-style" modes (model
 * council, etc.) slot in as the same unit.
 */
import type { Source } from '#/lib/tools/group-config'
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

/** Builds the mode's system prompt from runtime sources + user context. */
export type ModeInstructionsBuilder = (ctx: {
  sources: Source[]
  user?: UserContext | null
}) => string

/** Resolves the mode's tool budget for a request. */
export type ModeToolsResolver = (opts: {
  userId?: string
  threadId?: string | null
  sources: Source[]
}) => Promise<{ tools: import('ai').ToolSet; toolsContext: Record<string, unknown>; closeSandbox: () => Promise<void> }>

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
  /** Granular tool names this mode may call. Empty = from user sources. */
  tools: string[]
  /** When true, tools come from the user's active source toggles, not `tools`. */
  sourcesFromUser?: boolean
  /** When a mode has a fixed tool list, it is sealed from MCP apps. */
  allowMcp?: boolean
  /** Hidden from the picker/catalogue — the implicit default on /c/*. */
  main?: boolean
  /** Starter prompts shown on the catalogue. */
  suggestions: string[]
  /** Custom system-prompt builder. Falls back to the standard prompt. */
  buildInstructions?: ModeInstructionsBuilder
  /** Tool-budget resolver. Falls back to the standard source-based path. */
  resolveTools?: ModeToolsResolver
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