import type { ModeConfig } from '../types'
import { ClipboardList } from 'lucide-react'

/**
 * Adapted from `support/support-executive-summary-generator.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * Upstream is a consultant persona with a strict length budget (325–475 words)
 * and a quantified-finding rule. Both are kept, because the constraints are
 * what make the output useful rather than the persona name. The McKinsey/BCG
 * brand references are dropped — the frameworks are what matter, and naming
 * firms the user never hired invites the wrong kind of trust.
 */
export const modeConfig: ModeConfig = {
  id: 'exec-summary',
  name: 'Executive Summary',
  tagline: 'Long input, short decision',
  description:
    'Turns a document, thread or pile of notes into a one-page summary a busy person can act on. Leads with the decision, quantifies every finding, and names what is still unknown.',
  gradient: 'from-chart-1/25 to-chart-1/5',
  icon: ClipboardList,
  category: 'productivity',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: ['web_search', 'retrieve', 'datetime'],
  allowMcp: false,
  capabilities: {
    maxSteps: 12,
  },
  starterPrompt:
    'Summarise this into one page I can forward to my boss: the decision, the numbers, and the risks.',
  suggestions: [
    'Summarise this report into an executive brief',
    'Turn these meeting notes into decisions and owners',
    'What is the one-paragraph version of this?',
    'Give me the risks and the recommendation, not the history',
  ],
}
