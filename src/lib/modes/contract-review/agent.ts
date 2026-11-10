import type { ModeConfig } from '../types'
import { Scale } from 'lucide-react'

/**
 * Adapted from `specialized/legal-document-review.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * Kept: first-pass review, risk flagging, version comparison, and the discipline
 * that this accelerates a human reviewer rather than replacing one. Dropped:
 * any implication of legal advice, which the prompt now refuses explicitly.
 */
export const modeConfig: ModeConfig = {
  id: 'contract-review',
  name: 'Contract Review',
  tagline: 'First-pass review before a lawyer reads it',
  description:
    'Reads a contract and returns what a careful reviewer would flag: unusual clauses, one-sided terms, missing protections, and what changed between two versions. Preparation for a lawyer, not a substitute for one.',
  gradient: 'from-chart-2/25 to-chart-2/5',
  icon: Scale,
  category: 'productivity',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: ['datetime', 'web_search', 'retrieve'],
  allowMcp: false,
  capabilities: {
    maxSteps: 14,
  },
  starterPrompt:
    'Review this contract and flag the clauses that are one-sided or unusual, worst first.',
  suggestions: [
    'What changed between these two versions?',
    'Which clauses here would I regret signing?',
    'Is this termination clause normal?',
    'What is missing that should be in here?',
  ],
}
