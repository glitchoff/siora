import { Users } from 'lucide-react'
import type { ModeConfig } from '../types'

/**
 * Model Council — not an agent. It has no persona of its own: N models answer
 * the same question independently, and a synthesizer writes one reply that
 * says where they agree, where they disagree, and what only one of them found.
 *
 * The members are chosen in the composer (see the council model picker), not
 * here. This config only declares the execution shape; `chat-generation.ts`
 * branches on `capabilities.execution === 'council'`.
 *
 * Deliberately absent: `buildInstructions`. The synthesizer prompt is built at
 * run time from the members' answers, so a static persona would fight it.
 */
export const modeConfig: ModeConfig = {
  id: 'model-council',
  name: 'Model Council',
  tagline: 'Several models, one answer that says where they differ',
  description:
    'Runs your question through three models at once, then a synthesizer reports where they agree, where they disagree and what only one of them surfaced.',
  gradient: 'from-chart-3/25 to-chart-3/5',
  icon: Users,
  category: 'general',
  // No sandbox, no code tools, no MCP. The council's whole claim is that the
  // members answered independently; a synthesizer that ran code or reached a
  // connector would be a fourth opinion wearing the members' clothes. Search is
  // the only tool it gets, and only to check a contested claim.
  tools: ['web_search', 'datetime'],
  allowMcp: false,
  capabilities: {
    execution: 'council',
    // The synthesizer is a reader, not an investigator: one search at most, so
    // the step budget stays small and the reply stays short.
    maxSteps: 5,
  },
  starterPrompt: 'Should I take this job offer? Check my reasoning from three angles before I decide.',
  suggestions: [
    'Which of these two options is the better bet, and where would you push back?',
    'Check this claim from three angles before I act on it',
    'What am I missing in this plan?',
  ],
}
