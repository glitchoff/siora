/**
 * Mode resolution for a chat request — applies the active mode's tool budget,
 * system prompt, and default model to the hot path.
 *
 * Reused by `prepare-request.ts`: the resolved mode is a set of "flags and
 * conditionals" over the normal chat pipeline, not a separate code path.
 */
import { getMode } from './registry'
import type { ModeActionType, ModeConfig } from './types'
import type { Source } from '#/lib/tools/group-config'
import { buildSystemPrompt, type UserContext } from '#/lib/ai/system'

/** Build the system prompt for a mode, falling back to the standard prompt. */
export function buildModeSystemPrompt(
  modeId: string | undefined,
  ctx: { sources: Source[]; user?: UserContext | null },
): string | null {
  if (!modeId) return null
  const mode = getMode(modeId)
  if (!mode) return null
  if (mode.buildInstructions) return mode.buildInstructions({ sources: ctx.sources, user: ctx.user })
  return buildSystemPrompt(ctx.sources, ctx.user)
}

/** True when a mode has a fixed tool budget that overrides user sources. */
export function modeHasFixedTools(modeId: string | undefined): boolean {
  if (!modeId) return false
  const mode = getMode(modeId)
  return Boolean(mode && !mode.sourcesFromUser && mode.tools.length > 0)
}

/** True when a mode should be offered MCP connectors. */
export function modeAllowsMcp(modeId: string | undefined): boolean {
  // No mode (or an unknown one) means the default Siora behavior, which allows
  // MCP. Returning false here would silently strip connectors from any request
  // that omits `modeId`.
  if (!modeId) return true
  const mode = getMode(modeId)
  return mode ? Boolean(mode.allowMcp) : true
}

/** The mode's default model slug, or undefined (user's selection wins). */
export function modeDefaultModel(modeId: string | undefined): string | undefined {
  if (!modeId) return undefined
  const mode = getMode(modeId)
  return mode?.model
}

/** The mode's capability metadata, or an empty default. */
export function modeCapabilities(modeId: string | undefined): NonNullable<ModeConfig['capabilities']> {
  if (!modeId) return {}
  const mode = getMode(modeId)
  return mode?.capabilities ?? {}
}

/** Required MCP catalogIds, or an empty array. */
export function modeRequiredConnections(modeId: string | undefined): string[] {
  return modeCapabilities(modeId).connections ?? []
}

/**
 * Skill ids bundled with a mode, or an empty array.
 *
 * These are unioned with the user's enabled skills (see `resolveModeSkills`)
 * rather than replacing them, so disabling a skill in settings does not break
 * an agent that ships with it.
 */
export function modeBundledSkills(modeId: string | undefined): string[] {
  return modeCapabilities(modeId).skills ?? []
}

/**
 * The skill ids a mode's requests may load: the user's enabled set plus the
 * mode's bundled set. Deduplicated; order is user-first so ranking is stable.
 */
export function resolveModeSkills(
  modeId: string | undefined,
  userEnabled: string[],
): string[] {
  const bundled = modeBundledSkills(modeId)
  if (bundled.length === 0) return userEnabled
  return [...new Set([...userEnabled, ...bundled])]
}

/** True when a mode is schedulable (opt-in; default false). */
export function modeIsSchedulable(modeId: string | undefined): boolean {
  return Boolean(modeCapabilities(modeId).schedule?.schedulable)
}

/** The specialized schedule-action types a mode declares (`prompt` is implicit). */
export function modeScheduleActions(modeId: string | undefined): ModeActionType[] {
  return modeCapabilities(modeId).schedule?.actions ?? []
}

/**
 * Whether a mode may use a specific MCP connector by catalogId.
 *
 * A mode with `allowMcp` allows all connectors (and is not sealed). A mode that
 * `requires.connections` must be able to use exactly those catalogIds even when
 * sealed (e.g. `allowMcp: false`) — the connection agents are the point of the
 * feature. Otherwise sealed modes (fixed tools, no allowMcp) allow nothing.
 */
export function modeAllowsConnector(
  modeId: string | undefined,
  catalogId: string,
): boolean {
  if (!catalogId) return false
  const required = modeRequiredConnections(modeId)
  if (required.includes(catalogId)) return true
  // Not a required connection — fall back to the existing allowMcp gate.
  return modeAllowsMcp(modeId)
}