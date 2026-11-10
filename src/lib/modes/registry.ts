/**
 * Mode registry — the index that wires a mode config to its builders/resolvers.
 *
 * Mirrors siora-chat's `agents/` structure: each mode is a folder with an
 * `agent.ts` (config), `instructions.ts` (system-prompt builder) and
 * `tools.ts` (tool-budget resolver). The catalogue and composer read this
 * registry.
 *
 * A "mode" is a named persona + behavior a user can run a chat in. Agents are
 * the first kind; mode-style modes (e.g. model council) slot in as the same unit.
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
import { buildSioraInstructions } from './siora/instructions'
import { buildChessTeacherInstructions } from './chess-teacher/instructions'
import { buildMovieGuideInstructions } from './movie-guide/instructions'
import { buildNewspaperInstructions } from './newspaper/instructions'
import { buildDocumentGeneratorInstructions } from './document-generator/instructions'
import { buildTrendResearcherInstructions } from './trend-researcher/instructions'
import { buildExecSummaryInstructions } from './exec-summary/instructions'
import { resolveSioraTools } from './siora/tools'
import { resolveChessTeacherTools } from './chess-teacher/tools'
import { resolveMovieGuideTools } from './movie-guide/tools'
import { resolveNewspaperTools } from './newspaper/tools'
import { resolveModelCouncilTools } from './model-council/tools'
import { resolveDocumentGeneratorTools } from './document-generator/tools'
import { resolveTrendResearcherTools } from './trend-researcher/tools'
import { resolveExecSummaryTools } from './exec-summary/tools'
import type { ModeInstructionsBuilder, ModeToolsResolver } from './types'

/** The capped roster shown in the composer picker. Keep ~5-6 (cost). */
export const ACTIVE_MODES: string[] = [
  'siora',
  'chess-teacher',
  'movie-guide',
  'newspaper',
  'model-council',
  'document-generator',
  'trend-researcher',
  'exec-summary',
]

export const DEFAULT_MODE_ID = 'siora'

const INSTRUCTION_BUILDERS: Record<string, ModeInstructionsBuilder> = {
  siora: buildSioraInstructions,
  'chess-teacher': buildChessTeacherInstructions,
  'movie-guide': buildMovieGuideInstructions,
  newspaper: buildNewspaperInstructions,
  'document-generator': buildDocumentGeneratorInstructions,
  'trend-researcher': buildTrendResearcherInstructions,
  'exec-summary': buildExecSummaryInstructions,
}

const TOOL_RESOLVERS: Record<string, ModeToolsResolver> = {
  siora: resolveSioraTools,
  'chess-teacher': resolveChessTeacherTools,
  'movie-guide': resolveMovieGuideTools,
  newspaper: resolveNewspaperTools,
  'model-council': resolveModelCouncilTools,
  'document-generator': resolveDocumentGeneratorTools,
  'trend-researcher': resolveTrendResearcherTools,
  'exec-summary': resolveExecSummaryTools,
}

const MODE_CATALOG: ModeConfig[] = [
  siora,
  chessTeacher,
  movieGuide,
  newspaper,
  modelCouncil,
  documentGenerator,
  trendResearcher,
  execSummary,
]

export function getModeConfig(id: string): ModeConfig | undefined {
  return MODE_CATALOG.find((m) => m.id === id)
}

/** Resolve the full mode (config + builders + resolver), or undefined. */
export function getMode(id: string): ModeConfig | undefined {
  const cfg = getModeConfig(id)
  if (!cfg) return undefined
  const buildInstructions = INSTRUCTION_BUILDERS[cfg.id]
  const resolveTools = TOOL_RESOLVERS[cfg.id]
  return { ...cfg, buildInstructions, resolveTools }
}

/** Modes shown in the picker — the capped roster in catalogue order. */
export function getActiveModes(): ModeConfig[] {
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