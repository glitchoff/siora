/**
 * Schedule action handler registry.
 *
 * A schedule's `action` resolves to a handler keyed by `(agentId, actionType)`.
 * `prompt` is the default action (always supported); agents declare specialized
 * types (e.g. `chess_review`) via `schedule.actions`.
 *
 * Handler contract: given the run's action + inputs, produce the *prepared
 * user turns* (one per chunk) plus a skip signal. Specialized handlers own the
 * deterministic work (fetch → skip-if-empty → chunk); the generic `prompt`
 * handler produces a single turn from the schedule's prompt.
 *
 * See `guide/agent-capability-model.md` §3 and TICKET-050.
 */
import type { ScheduleAction } from '#/lib/schedules/service'
import { getModeConfig } from '#/lib/modes/registry'
import { retiredChessReviewHandler } from '#/lib/schedules/actions/chess-review'
import { newspaperEditionHandler } from '#/lib/schedules/actions/newspaper'

/** One prepared agent turn to run (via the headless /start-scheduled entry). */
export interface PreparedTurn {
  /** The user turn content. */
  content: string
  /** Chunk index (0-based) within the run, for multi-chunk runs. */
  chunkIndex: number
}

export interface ActionHandlerResult {
  /** True when the run should be skipped entirely (no model calls, no credits). */
  skip: boolean
  /** Why it was skipped (for the ledger). */
  skipReason?: string
  /** Prepared turns to dispatch (one agent turn each). */
  turns: PreparedTurn[]
}

export type ActionHandler = (
  ctx: {
    userId: string
    action: ScheduleAction
    inputs: Record<string, unknown> | null
    /** IANA zone of the schedule — handlers must not trust the Worker clock. */
    timezone?: string
    /** ISO-3166 alpha-2 from the schedule's context, if set. */
    country?: string | null
  },
) => Promise<ActionHandlerResult>

const registry = new Map<string, ActionHandler>()

/** Register an action handler for an agent. `prompt` is handled generically. */
export function registerAction(agentId: string, type: string, handler: ActionHandler): void {
  registry.set(`${agentId}:${type}`, handler)
}

/** Resolve a schedule action to a handler, or null if unsupported. */
export function resolveAction(agentId: string, action: ScheduleAction): ActionHandler | null {
  if (action.type === 'prompt') return promptActionHandler
  return registry.get(`${agentId}:${action.type}`) ?? null
}

/** Generic prompt action — one turn from the schedule's prompt + inputs. */
const promptActionHandler: ActionHandler = async ({ action, inputs }) => {
  const prompt = action.type === 'prompt' ? action.prompt : ''
  const inputNote = inputs ? `\nInputs: ${JSON.stringify(inputs)}` : ''
  return { skip: false, turns: [{ content: `${prompt}${inputNote}`, chunkIndex: 0 }] }
}

/** True when an agent declares a given action type (or it's prompt). */
export function agentSupportsAction(agentId: string, action: ScheduleAction): boolean {
  if (action.type === 'prompt') return true
  const mode = getModeConfig(agentId)
  return Boolean(mode?.capabilities?.schedule?.actions?.includes(action.type))
}

// Register built-in specialized action handlers.
// Tombstone: the Chess Reviewer agent was removed, but schedules that still
// point at this action must skip cleanly rather than fail-and-hold.
registerAction('chess-reviewer', 'chess_review', retiredChessReviewHandler)
registerAction('newspaper', 'newspaper_edition', newspaperEditionHandler)