import { buildSystemPrompt, type UserContext } from '#/lib/ai/system'
import type { Source } from '#/lib/tools/group-config'
import type { ModeInstructionsBuilder } from '../types'

/**
 * The main Siora mode's instructions ARE the standard system prompt. Its tool
 * budget comes from the user's active sources (sourcesFromUser), so the base
 * builder is used directly — no persona prefix.
 */
export const buildSioraInstructions: ModeInstructionsBuilder = ({
  sources,
  user,
}: {
  sources: Source[]
  user?: UserContext | null
}) => {
  return buildSystemPrompt(sources, user)
}