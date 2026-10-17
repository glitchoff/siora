/**
 * Mode resolution for a chat request — applies the active mode's tool budget,
 * system prompt, and default model to the hot path.
 *
 * Reused by `prepare-request.ts`: the resolved mode is a set of "flags and
 * conditionals" over the normal chat pipeline, not a separate code path.
 */
import { getMode } from './registry'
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