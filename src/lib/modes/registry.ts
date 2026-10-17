/**
 * Mode registry — the "modes" a user can run a chat in.
 *
 * A mode is a named persona + behavior config, shown in the composer's mode
 * picker and on the /agents catalogue. Agents are the first kind of mode
 * (a persona + instruction builder + a sealed/derived tool budget); "mode-style"
 * modes like a model council can be added later as the same unit.
 *
 * The ACTIVE roster is deliberately small (capped ~5-6) so the picker stays
 * tight and cost stays low — see .memory/guide/modes.md.
 *
 * Seeded from siora-chat's `agents/` registry (registry.ts, types.ts, server.ts)
 * and adapted: no workflow graphs, no Mastra, model resolution stays Siora's.
 */

import type { Source } from '#/lib/tools/group-config'
import type { UserContext } from '#/lib/ai/system'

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

/** Default model slug to use when this mode starts a chat (Siora's catalog). */
export type ModeModel = string | undefined

export interface ModeConfig {
  id: string
  name: string
  tagline: string
  description: string
  /** Tailwind gradient classes for the avatar chip. */
  gradient: string
  category: ModeCategory
  /** Default Siora model slug; undefined = user's selected model. */
  model?: ModeModel
  /** Granular tool names this mode may call. Empty = from user sources. */
  tools: string[]
  /** When true, tools come from the user's active source toggles, not `tools`. */
  sourcesFromUser?: boolean
  /** Hidden from the picker/catalogue — the implicit default on /c/*. */
  main?: boolean
  /** Starter prompts shown on the catalogue. */
  suggestions: string[]
  /** Optional custom system-prompt builder. Falls back to buildSystemPrompt. */
  buildInstructions?: ModeInstructionsBuilder
}

/**
 * The capped set of modes shown in the composer picker. Keep small (~5-6) —
 * cost scales with active modes and model calls per chat. Add to
 * MODE_CATALOG first, then to this roster.
 */
export const ACTIVE_MODES: string[] = ['siora', 'chess-teacher']

/** The default mode (the main Siora assistant). */
export const DEFAULT_MODE_ID = 'siora'

export const MODE_CATALOG: ModeConfig[] = [
  {
    id: 'siora',
    name: 'Siora',
    tagline: 'Your all-purpose assistant',
    description:
      'The main Siora assistant. Answers from any source you turn on — web, code, academic, sports, crypto, sandbox — with full tool use and your model of choice.',
    gradient: 'from-primary/20 to-primary/5',
    category: 'general',
    tools: [],
    sourcesFromUser: true,
    main: true,
    suggestions: [
      'Summarize today\'s top news',
      'What\'s happening in crypto right now?',
      'Compare two technical approaches',
      'Help me write a function',
    ],
  },
  {
    id: 'chess-teacher',
    name: 'Chess Teacher',
    tagline: 'Your personal chess coach',
    description:
      'A patient coach who explains openings, middlegame plans, endgame technique, and tactics at your level. Analyze positions, learn patterns, and level up your game.',
    gradient: 'from-chart-3/25 to-chart-3/5',
    category: 'general',
    model: 'siora-cf-glm-4.7-flash',
    tools: [
      'analyze_chess_position',
      'explore_chess_opening',
      'get_chess_puzzle',
      'get_chess_tablebase',
      'get_chess_games',
      'get_chess_player',
      'web_search',
      'retrieve',
    ],
    suggestions: [
      'Teach me the Italian Game for White',
      'What\'s the best way to study endgames?',
      'Explain why my last move was a blunder',
      'Give me a middlegame puzzle to solve',
    ],
  },
]

export function getModeConfig(id: string): ModeConfig | undefined {
  return MODE_CATALOG.find((m) => m.id === id)
}

/** Modes shown in the picker — the capped roster in catalogue order. */
export function getActiveModes(): ModeConfig[] {
  return ACTIVE_MODES.map((id) => getModeConfig(id)).filter(
    (m): m is ModeConfig => m !== undefined,
  )
}

/** Modes shown on the /agents catalogue — excludes the implicit main mode. */
export function getPublicModes(): ModeConfig[] {
  return MODE_CATALOG.filter((m) => !m.main)
}