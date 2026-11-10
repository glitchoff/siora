import type { ModeConfig } from '../types'
import { Telescope } from 'lucide-react'

/**
 * Adapted from `product/product-trend-researcher.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * Upstream lists paid intelligence tools (SEMrush, Ahrefs, SimilarWeb,
 * CB Insights, PitchBook) that this platform does not have. The port keeps the
 * method — weak signals, cross-industry patterns, adoption curves — and states
 * plainly that the evidence comes from public web and academic search, so the
 * agent cannot pretend to have analyst access it lacks.
 *
 * Dropped from upstream: the paid intelligence tooling and the confidence that
 * comes with it. The method survives; the data access does not exist here.
 */
export const modeConfig: ModeConfig = {
  id: 'trend-researcher',
  name: 'Trend Researcher',
  tagline: 'Spots what is moving before it is obvious',
  description:
    'Market intelligence from public evidence: emerging trends, competitive moves and where a category is heading. Separates a real signal from a loud one, and says how confident it is.',
  gradient: 'from-chart-3/25 to-chart-3/5',
  icon: Telescope,
  category: 'research',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: ['web_search', 'retrieve', 'academic_search', 'read_paper_abstract', 'datetime'],
  allowMcp: false,
  capabilities: {
    maxSteps: 20,
  },
  starterPrompt:
    'What is actually happening in the AI agent tooling market right now — who is gaining, and on what evidence?',
  suggestions: [
    'Is the "AI browser" category real or a demo cycle?',
    'Map the competitive landscape for developer tooling',
    'What early signals are worth watching in payments?',
    'Where is the category heading over the next year?',
  ],
}
