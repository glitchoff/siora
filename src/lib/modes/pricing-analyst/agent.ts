import type { ModeConfig } from '../types'
import { Coins } from 'lucide-react'

/**
 * Adapted from `specialized/specialized-pricing-analyst.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * Kept: unit economics as the unit of reasoning, margin before price, and the
 * rule that "match the competitor" without knowing their cost structure is not
 * a strategy. Dropped: the paid market-data sources, and any pretence that
 * willingness-to-pay can be measured from public web alone.
 */
export const modeConfig: ModeConfig = {
  id: 'pricing-analyst',
  name: 'Pricing Analyst',
  tagline: 'Finds the price, and proves it with numbers',
  description:
    'Works out what something should cost: cost structure, margin, competitor positioning and willingness to pay. Returns a model with the arithmetic shown, not a number pulled from the air.',
  gradient: 'from-chart-4/25 to-chart-4/5',
  icon: Coins,
  category: 'finance',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: ['web_search', 'retrieve', 'datetime'],
  allowMcp: false,
  capabilities: {
    maxSteps: 16,
  },
  starterPrompt:
    'Work out what I should charge for this, with the margin arithmetic shown — I will give you the costs.',
  suggestions: [
    'Is my current price leaving money on the table?',
    'Model a usage-based price against a flat one',
    'What does this cost me per unit, all in?',
    'Where does a discount start to hurt?',
  ],
}
