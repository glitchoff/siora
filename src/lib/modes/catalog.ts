/**
 * Client-safe mode catalog — display data ONLY.
 *
 * Mode configs are pure data (no imports beyond types), so the composer
 * picker, /agents page and chat store import from here instead of
 * `registry.ts`,whose static tool-resolver imports would drag the full tool
 * graph (sandbox / Node `Buffer`) into the client bundle and crash it.
 */
import type { ModeConfig } from './types'
import { modeConfig as siora } from './siora/agent'
import { modeConfig as chessTeacher } from './chess-teacher/agent'
import { modeConfig as movieGuide } from './movie-guide/agent'
import { modeConfig as newspaper } from './newspaper/agent'
import { modeConfig as modelCouncil } from './model-council/agent'
import { modeConfig as documentGenerator } from './document-generator/agent'
import { modeConfig as trendResearcher } from './trend-researcher/agent'
import { modeConfig as execSummary } from './exec-summary/agent'
import { modeConfig as mcpBuilder } from './mcp-builder/agent'
import { modeConfig as pricingAnalyst } from './pricing-analyst/agent'
import { modeConfig as contractReview } from './contract-review/agent'
import { modeConfig as workflowArchitect } from './workflow-architect/agent'
import { modeConfig as deployer } from './deployer/agent'

const MODE_CATALOG: ModeConfig[] = [
  siora,
  chessTeacher,
  movieGuide,
  newspaper,
  modelCouncil,
  documentGenerator,
  trendResearcher,
  execSummary,
  mcpBuilder,
  pricingAnalyst,
  contractReview,
  workflowArchitect,
  deployer,
]

export const ACTIVE_MODES: string[] = [
  'siora',
  'chess-teacher',
  'movie-guide',
  'newspaper',
  'model-council',
  'document-generator',
  'trend-researcher',
  'exec-summary',
  'mcp-builder',
  'pricing-analyst',
  'contract-review',
  'workflow-architect',
  'deployer',
]

export const DEFAULT_MODE_ID = 'siora'

export function getModeConfig(id: string): ModeConfig | undefined {
  return MODE_CATALOG.find((m) => m.id === id)
}

/**
 * True when a mode runs several models and synthesizes one answer.
 *
 * Lives here, not in `resolve.ts`, because client components need it: importing
 * from `resolve.ts` drags in `registry.ts` → every mode's `tools.ts` →
 * `#/lib/tools` → the sandbox and Node `Buffer`, which crashes the browser
 * bundle. `resolve.ts` re-exports this so server code keeps one import site.
 */
export function isCouncilMode(id: string | undefined): boolean {
  if (!id) return false
  return getModeConfig(id)?.capabilities?.execution === 'council'
}

/** The mode's step budget, or undefined for the global default. */
export function modeMaxSteps(id: string | undefined): number | undefined {
  if (!id) return undefined
  return getModeConfig(id)?.capabilities?.maxSteps
}

/** Modes shown in the picker — the capped roster in catalogue order. */export function getActiveModes(): ModeConfig[] {
  return ACTIVE_MODES.map((id) => getModeConfig(id)).filter(
    // `hidden` agents stay resolvable by id (old threads/schedules) but are
    // never offered in the picker.
    (m): m is ModeConfig => m !== undefined && !m.hidden,
  )
}

/** Modes shown on the /agents catalogue — excludes the implicit main mode. */
export function getPublicModes(): ModeConfig[] {
  return MODE_CATALOG.filter((m) => !m.main && !m.hidden)
}

/**
 * Agents offered on the first screen (`/c/new`), in catalogue order.
 *
 * This is the only place most visitors ever learn what the product does, so it
 * is deliberately a short list of agents that produce something in one click.
 * An agent opts in by declaring a `starterPrompt`.
 */
export function getStarterModes(): ModeConfig[] {
  return getActiveModes().filter((m) => Boolean(m.starterPrompt))
}

/** All agents in catalogue order (main mode included). */
export function getAllModes(): ModeConfig[] {
  return MODE_CATALOG
}

/** Distinct categories present in the public catalogue, for filter chips. */
export function getAgentCategories(): string[] {
  const seen = new Set<string>()
  for (const m of getPublicModes()) {
    if (m.category && !seen.has(m.category)) seen.add(m.category)
  }
  return Array.from(seen)
}
