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
import { modeConfig as mcpBuilder } from './mcp-builder/agent'
import { modeConfig as pricingAnalyst } from './pricing-analyst/agent'
import { modeConfig as contractReview } from './contract-review/agent'
import { modeConfig as workflowArchitect } from './workflow-architect/agent'
import { modeConfig as prototypeDeployer } from './prototype-deployer/agent'
import { modeConfig as browser } from './browser/agent'
import { buildSioraInstructions } from './siora/instructions'
import { buildChessTeacherInstructions } from './chess-teacher/instructions'
import { buildMovieGuideInstructions } from './movie-guide/instructions'
import { buildNewspaperInstructions } from './newspaper/instructions'
import { buildDocumentGeneratorInstructions } from './document-generator/instructions'
import { buildTrendResearcherInstructions } from './trend-researcher/instructions'
import { buildExecSummaryInstructions } from './exec-summary/instructions'
import { buildMcpBuilderInstructions } from './mcp-builder/instructions'
import { buildPricingAnalystInstructions } from './pricing-analyst/instructions'
import { buildContractReviewInstructions } from './contract-review/instructions'
import { buildWorkflowArchitectInstructions } from './workflow-architect/instructions'
import { buildPrototypeDeployerInstructions } from './prototype-deployer/instructions'
import { buildBrowserInstructions } from './browser/instructions'
import { resolveSioraTools } from './siora/tools'
import { resolveChessTeacherTools } from './chess-teacher/tools'
import { resolveMovieGuideTools } from './movie-guide/tools'
import { resolveNewspaperTools } from './newspaper/tools'
import { resolveModelCouncilTools } from './model-council/tools'
import { resolveDocumentGeneratorTools } from './document-generator/tools'
import { resolveTrendResearcherTools } from './trend-researcher/tools'
import { resolveExecSummaryTools } from './exec-summary/tools'
import { resolveMcpBuilderTools } from './mcp-builder/tools'
import { resolvePricingAnalystTools } from './pricing-analyst/tools'
import { resolveContractReviewTools } from './contract-review/tools'
import { resolveWorkflowArchitectTools } from './workflow-architect/tools'
import { resolvePrototypeDeployerTools } from './prototype-deployer/tools'
import { resolveBrowserTools } from './browser/tools'
import type { ModeInstructionsBuilder, ModeToolsResolver } from './types'

/**
 * The roster shown in the composer picker.
 *
 * Previously capped at ~5-6 for cost. The cap is now on *behaviour*, not count:
 * every agent declares a sealed tool list (`allowMcp: false` everywhere except
 * Siora), a step budget, and a model, so an agent costs what its config says it
 * costs. `src/lib/modes/agents.test.ts` enforces those invariants, which is a
 * stronger guarantee than keeping the list short.
 */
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
  'prototype-deployer',
  'browser',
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
  'mcp-builder': buildMcpBuilderInstructions,
  'pricing-analyst': buildPricingAnalystInstructions,
  'contract-review': buildContractReviewInstructions,
  'workflow-architect': buildWorkflowArchitectInstructions,
  'prototype-deployer': buildPrototypeDeployerInstructions,
  browser: buildBrowserInstructions,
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
  'mcp-builder': resolveMcpBuilderTools,
  'pricing-analyst': resolvePricingAnalystTools,
  'contract-review': resolveContractReviewTools,
  'workflow-architect': resolveWorkflowArchitectTools,
  'prototype-deployer': resolvePrototypeDeployerTools,
  browser: resolveBrowserTools,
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
  mcpBuilder,
  pricingAnalyst,
  contractReview,
  workflowArchitect,
  prototypeDeployer,
  browser,
]

/**
 * Ids that were renamed after shipping. Old threads store `modeId` in
 * `threads.metadata` and old schedules store `agent_id`, so a rename without an
 * alias silently downgrades those rows to the default Siora mode — the thread
 * keeps its history but loses its agent, model and tools.
 *
 * `deployer` → `prototype-deployer` (2026-11-10): "Deployer" read as a DevOps
 * tool rather than "prototype it and put it online".
 *
 * `distribute` → `siora` (2026-11-15): the agent was removed outright. Six
 * threads still carry the id; without this they resolve to nothing and run with
 * no mode at all. Pointing them at Siora is the honest landing place — the
 * agent is gone, the history is not, and Siora is what they would have got by
 * default anyway.
 */
const MODE_ID_ALIASES: Record<string, string> = {
  deployer: 'prototype-deployer',
  distribute: 'siora',
}

export function getModeConfig(id: string): ModeConfig | undefined {
  const resolved = MODE_ID_ALIASES[id] ?? id
  return MODE_CATALOG.find((m) => m.id === resolved)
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