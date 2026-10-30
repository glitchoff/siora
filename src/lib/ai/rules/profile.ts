import type { UserContext } from '#/lib/ai/system'

/**
 * The `USER PROFILE` block, shared by the generic Siora prompt and every agent
 * persona.
 *
 * Agents are their own system prompt — they never compose `buildSystemPrompt`
 * — so without this they were the one place the portrait was fetched, passed
 * in via `UserContext`, and then silently dropped (TICKET-067). A chess coach
 * that does not know the user's rating is just a chess engine with manners.
 *
 * Returns `''` when memory is off or empty. Absence is meaningful:
 * `rules/tools.ts` tells the model not to call the memory tools when no block
 * is present, so an empty string must not produce a stray heading.
 */
export function userProfileSection(user?: UserContext | null): string {
  const portrait = user?.portrait?.trim()
  if (!portrait) return ''
  // Backticks and CRs stripped so a portrait line can never break out of the
  // block or start a code fence. Same sanitisation as `system.ts`.
  const safe = portrait.replace(/[`]/g, "'").replace(/\r/g, '')
  const name = user?.name?.trim()

  return `## USER PROFILE
What you already know about this user (their own words, remembered across chats). Use it to personalise answers without restating it back at them.${name ? `\n\nThe user's name is ${name}.` : ''}

${safe}`
}
