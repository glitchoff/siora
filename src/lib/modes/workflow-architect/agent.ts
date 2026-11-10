import type { ModeConfig } from '../types'
import { GitBranch } from 'lucide-react'

/**
 * Adapted from `specialized/specialized-workflow-architect.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * Kept: the whole method — name every path before code is written, give every
 * failure mode a recovery, give every handoff a contract, and treat an
 * unwritten assumption as a future bug. That is the most transferable idea in
 * the entire roster. Dropped: the emoji-led tone and the claim to cover
 * "every" path, which no spec ever does.
 */
export const modeConfig: ModeConfig = {
  id: 'workflow-architect',
  name: 'Workflow Architect',
  tagline: 'Maps every path before anything is built',
  description:
    'Turns a feature idea into a build-ready spec: every branch, every failure mode, every recovery and every handoff between systems, named and written down. Finds the question nobody asked before it becomes a bug at step 7 of 12.',
  gradient: 'from-chart-3/25 to-chart-3/5',
  icon: GitBranch,
  category: 'code',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: ['datetime'],
  allowMcp: false,
  capabilities: {
    maxSteps: 8,
  },
  starterPrompt:
    'Spec this feature: every path, every failure, every recovery — before I write any code.',
  suggestions: [
    'What happens if this step takes longer than expected?',
    'Map the failure modes for this payment flow',
    'Where are the unwritten assumptions in this plan?',
    'Define the handoff contract between these two services',
  ],
}
