import { buildSystemPrompt, type UserContext } from '#/lib/ai/system'
import type { ModeInstructionsBuilder } from '../types'

/**
 * The main Siora mode's instructions ARE the standard system prompt. Its tool
 * budget is the fixed chat budget (sourcesFromUser), so the base builder is
 * used directly — no persona prefix.
 */
export const buildSioraInstructions: ModeInstructionsBuilder = ({
  user,
}: {
  user?: UserContext | null
}) => {
  return buildSystemPrompt(user)
}
