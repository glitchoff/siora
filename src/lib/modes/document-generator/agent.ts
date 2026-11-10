import type { ModeConfig } from '../types'
import { FileText } from 'lucide-react'

/**
 * Adapted from `specialized/specialized-document-generator.md` in
 * msitarzewski/agency-agents (MIT).
 *
 * The upstream judgment is kept: right format for the job, styles over hardcoded
 * fonts, data-driven, accessible, present the file.
 *
 * Dropped from upstream: the per-language library lists (the skills carry the
 * toolchain) and the "ask before generating" flow (impossible in a scheduled
 * run).
 *
 * **The sandbox here is ephemeral.** One container per thread, destroyed after
 * 10 minutes idle (guide/sandbox.md), so nothing written to it survives to the
 * next turn. The only durable output is what `sandbox_present_files` puts in R2.
 * That constraint shapes this agent: it builds, runs and presents in **one
 * turn**, and a later request regenerates from the conversation rather than
 * from a script left on disk.
 */
export const modeConfig: ModeConfig = {
  id: 'document-generator',
  name: 'Document Builder',
  tagline: 'Turns data into a real PDF, deck or spreadsheet',
  description:
    'Generates a document from code and hands you the file: PDF reports, slide decks, spreadsheets and Word files with proper styles, charts and consistent branding. Built to finish in one turn — you get the artifact, not a script to run yourself.',
  gradient: 'from-chart-4/25 to-chart-4/5',
  icon: FileText,
  category: 'productivity',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: [
    'sandbox_bash',
    'sandbox_setup',
    'sandbox_create_file',
    'sandbox_str_replace',
    'sandbox_view',
    'sandbox_present_files',
    'sandbox_search_skill',
    'sandbox_load_skill',
    'datetime',
  ],
  allowMcp: false,
  capabilities: {
    setup: { skills: ['pdf', 'pptx', 'docx', 'data-visualization'] },
    maxSteps: 24,
    skills: ['pdf', 'pptx', 'docx', 'data-visualization'],
  },
  starterPrompt:
    'Build me a one-page PDF report from this data, with a chart and a clear summary at the top.',
  suggestions: [
    'Turn this CSV into a formatted spreadsheet with a summary sheet',
    'Make a 6-slide deck from my notes',
    'Generate an invoice as a PDF',
    'Build a quarterly report from the numbers I paste next',
  ],
}
